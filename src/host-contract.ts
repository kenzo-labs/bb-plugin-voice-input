import { z } from "zod";
import { defineRpcContract } from "@get-bb/plugin-sdk";
import { managementContract } from "./contract.js";
import { tinyStream } from "./tiny-server.js";
import { streamLanguages } from "./speech-packs.js";

export const hostContract = defineRpcContract({
  ...managementContract,
  tinySpeech: {
    input: z.object({
      request: tinyStream.input.optional(),
      config: z.object({
        tinyLanguage: z.enum(streamLanguages),
        tinyWarm: z.boolean(),
        tinyTerms: z.boolean(),
      }).optional(),
    }).strict(),
    output: tinyStream.output,
  },
});
