import { z } from "zod";
import { defineRpcContract } from "@get-bb/plugin-sdk";
import { managementContract } from "./contract.js";
import { hubAction, hubId } from "./hub.ts";
import { tinyStream } from "./tiny-server.js";
import { streamLanguages } from "./speech-packs.js";

export const hostContract = defineRpcContract({
  ...managementContract,
  hubAction,
  tinySpeech: {
    input: z.object({
      request: tinyStream.input.optional(),
      config: z.object({
        streamModel: z.union([z.literal("tinyasr"), hubId]),
        tinyLanguage: z.enum(streamLanguages),
        tinyWarm: z.boolean(),
        tinyTerms: z.boolean(),
      }).optional(),
    }).strict(),
    output: tinyStream.output,
  },
});
