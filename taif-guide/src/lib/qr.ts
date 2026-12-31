import { getPlace } from "./data";
/** يقبل روابط التطبيق /place/<id> فقط، ولا يفتح أي رابط خارجي من رمز مجهول. */
export function placeIdFromQr(text: string): string | null {
  const id = text.match(/\/place\/([a-z0-9-]+)(?:[/?#]|$)/)?.[1];
  return id && getPlace(id) ? id : null;
}
