import path from "path";
import crypto from "crypto";
import { isAdmin, getUser } from "@/lib/db";
import { remote, remoteOn } from "@/lib/remote";
import { b2On, b2SignUpload, VIDEO_LIMIT_B2 } from "@/lib/storage";

export const dynamic = "force-dynamic";

const LIMITS = { image: 5 * 1024 * 1024, video: 50 * 1024 * 1024, audio: 15 * 1024 * 1024, doc: 20 * 1024 * 1024 };
const EXT = {
  "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
  "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
  "audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mpeg": ".mp3", "audio/mp4": ".m4a", "audio/wav": ".wav",
  "application/pdf": ".pdf", "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.ms-excel": ".xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/vnd.ms-powerpoint": ".ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
  "text/plain": ".txt", "text/csv": ".csv",
};

/* Signs a Supabase Storage upload URL so the browser can PUT the file
   directly to storage — bytes never pass through this server, so host
   request-body caps (e.g. Vercel's ~4.5MB) can't kill big videos.
   { local:true } = no remote storage, caller falls back to multipart. */
export async function POST(req) {
  if (!(await isAdmin()) && !(await getUser())) {
    return Response.json({ success: false }, { status: 401 });
  }
  let b = {};
  try { b = await req.json(); } catch {}
  const kind = String(b.kind || "");
  const limit = LIMITS[kind];
  if (!limit) return Response.json({ success: false, error: "Bad kind" }, { status: 400 });
  /* videos get B2's bigger ceiling when configured; everything else keeps
     its normal cap */
  const effLimit = kind === "video" && b2On ? VIDEO_LIMIT_B2 : limit;
  if (Number(b.size) > effLimit) return Response.json({ success: false, error: "File too large" }, { status: 400 });
  if (!remoteOn && !(kind === "video" && b2On)) return Response.json({ success: true, local: true });
  const mime = String(b.mime || "");
  const ext = EXT[mime] || path.extname(String(b.name || "")).toLowerCase() || ".bin";
  /* videos -> B2 presigned PUT (kind=video only; images/audio/docs stay on
     Supabase so their existing flow is untouched) */
  if (kind === "video" && b2On) {
    const b2 = b2SignUpload(crypto.randomBytes(12).toString("hex") + ext, mime || "application/octet-stream");
    if (!b2) return Response.json({ success: false, error: "Sign failed" }, { status: 500 });
    return Response.json({ success: true, provider: "b2", signedUrl: b2.signedUrl, name: b2.name });
  }
  const name = crypto.randomBytes(12).toString("hex") + ext;
  const signed = await remote.signUpload(name);
  if (!signed?.signedUrl) return Response.json({ success: false, error: "Sign failed" }, { status: 500 });
  return Response.json({ success: true, signedUrl: signed.signedUrl, name });
}
