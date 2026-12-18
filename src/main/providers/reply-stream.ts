import { JSONParser } from "@streamparser/json";

// Providers stream a structured answer. Only its top-level reply is chat text.
// The complete provider result still goes through the normal schema validation.
export function replyStream(onReply: (reply: string) => void) {
  const parser = new JSONParser({
    paths: ["$.reply"],
    emitPartialTokens: true,
    emitPartialValues: true,
    keepStack: false,
  });
  let active = true;
  let highSurrogate = "";
  let previous = "";
  parser.onValue = ({ value }) => {
    if (typeof value === "string" && value !== previous) {
      previous = value;
      onReply(value);
    }
  };
  parser.onError = () => {
    active = false;
  };
  return (delta: string) => {
    if (!active || !delta) return;
    let chunk = highSurrogate + delta;
    const tail = chunk.charCodeAt(chunk.length - 1);
    highSurrogate = tail >= 0xd800 && tail <= 0xdbff ? chunk.slice(-1) : "";
    if (highSurrogate) chunk = chunk.slice(0, -1);

    // The tokenizer emits partial strings only between complete escapes.
    // Publish the readable prefix even if the next escape spans two frames.
    const escape = /\\(?:u[\da-fA-F]{0,3})?$/.exec(chunk);
    if (escape && escape.index > 0) {
      parser.write(chunk.slice(0, escape.index));
      chunk = chunk.slice(escape.index);
    }
    if (active && chunk) parser.write(chunk);
  };
}
