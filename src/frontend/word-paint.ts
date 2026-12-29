// Only the provisional segment is compared. The confirmed draft is never tokenized.
type Range = {from:number,to:number}
export function wordPaint(previous:string, text:string, offset:number) {
 const words=Array.from(text.matchAll(/\S+/gu))
 const old=previous.match(/\S+/gu)??[]
 const paint: Record<string,Range[]>={}
 // Keep unchanged words still even if a correction shifts the rest of the sentence.
 const same=new Set<number>()
 let i=old.length,j=words.length
 if(i*j<=65536){
  const lengths=Array.from({length:i+1},()=>new Uint16Array(j+1))
  for(let a=1;a<=i;a++)for(let b=1;b<=j;b++)
   lengths[a][b]=old[a-1]===words[b-1][0]?lengths[a-1][b-1]+1:Math.max(lengths[a-1][b],lengths[a][b-1])
  while(i&&j){
   if(lengths[i][j-1]===lengths[i][j])j--
   else if(old[i-1]===words[j-1][0]){same.add(--j);i--}
   else i--
  }
 }else words.forEach((m,k)=>{if(m[0]===old[k])same.add(k)})
 let step=0
 words.forEach((m,k)=>{
  const tail=k>=words.length-3
  const fresh=!same.has(k)
  if(!tail&&!fresh)return
  const name=fresh?(tail?'soft':'word')+Math.min(step++,2):'tail'
  const from=offset+m.index!
  ;(paint[name]??=[]).push({from,to:from+m[0].length})
 })
 return paint
}
