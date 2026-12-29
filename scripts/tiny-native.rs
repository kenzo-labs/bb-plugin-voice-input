// One process per live stream. stdin: length-prefixed PCM16LE. stdout: one
// UTF-8 line per update. No audio files or network calls.
use std::io::{self, Read, Write};
use std::process::Command;
use tinyasr::{Event, Files, Models, Options, Session, Word};

fn inflate(file: &str) -> Vec<u8> {
    let output = Command::new("gzip")
        .args(["-dc", "--", file])
        .output()
        .unwrap();
    assert!(output.status.success());
    output.stdout
}

fn main() -> io::Result<()> {
    let args: Vec<_> = std::env::args().collect();
    let mut lang = args[1].clone();
    let mut models = Models::load(Files {
        asr: &inflate(&args[2]),
        vad: &inflate(&args[3]),
    })
    .unwrap();
    models.set_threads(2);
    let mut session = None;
    let mut initial = Vec::new();
    let mut stable = Vec::<Word>::new();
    let mut partial = Vec::<Word>::new();
    let mut input = io::stdin().lock();
    let mut out = io::stdout().lock();
    writeln!(out)?;
    out.flush()?;
    loop {
        let mut size = [0; 4];
        input.read_exact(&mut size)?;
        let len = u32::from_le_bytes(size) as usize;
        assert!(len <= 192000 && len % 2 == 0);
        let mut bytes = vec![0; len];
        input.read_exact(&mut bytes)?;
        let pcm = bytes
            .chunks_exact(2)
            .map(|p| i16::from_le_bytes([p[0], p[1]]) as f32 / 32768.);
        let mut events = Vec::new();
        if session.is_none() {
            initial.extend(pcm);
            if lang == "auto" || lang.contains(',') {
                if !initial.iter().any(|v: &f32| v.abs() > 0.012) {
                    initial.clear();
                }
                if initial.len() < 16000 && len != 0 {
                    writeln!(out)?;
                    out.flush()?;
                    continue;
                }
                if initial.is_empty() {
                    writeln!(out)?;
                    return out.flush();
                }
                let lid = tinyasr::lid::Model::from_bytes(&inflate(&args[4])).unwrap();
                let allowed = if lang == "auto" {
                    models.langs()
                } else {
                    lang.split(',').collect()
                };
                lang = lid
                    .detect(&initial, &allowed)
                    .map_or_else(|| allowed[0].to_owned(), |(language, _)| language);
            }
            let start = std::time::Instant::now();
            let opts = Options {
                beam: 1,
                clock: Some(Box::new(move || start.elapsed().as_secs_f64())),
                ..Default::default()
            };
            let mut active = Session::new(&models, &lang, opts).unwrap();
            if args[5] == "terms" {
                active.set_context_phrases(&["BB", "LLM"], 1.5);
            }
            events = active.push(&initial);
            session = Some(active);
        } else if len != 0 {
            events = session.as_mut().unwrap().push(&pcm.collect::<Vec<_>>());
        }
        if len == 0 {
            events.extend(session.as_mut().unwrap().finish());
        }
        for event in events {
            match event {
                Event::Commit(words) => {
                    stable.extend(words);
                    partial.clear();
                }
                Event::Replace(words) => {
                    stable = words;
                    partial.clear();
                }
                Event::Partial { mut open, tail } => {
                    open.extend(tail);
                    partial = open;
                }
                Event::Eou { .. } => {}
            }
        }
        let mut text = String::new();
        if len != 0 || partial.is_empty() {
            for word in stable.iter().chain(&partial) {
                if !word.join && !text.is_empty() {
                    text.push(' ');
                }
                text.push_str(&word.text);
            }
        }
        writeln!(out, "{}", text.replace(['\n', '\r'], " "))?;
        out.flush()?;
        if len == 0 {
            return Ok(());
        }
    }
}
