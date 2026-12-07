/**
 * Video -> canvas helpers for guided capture. The viewfinder shows a 3:4
 * portrait crop of the camera (object-fit: cover); analysis frames, check-6
 * frames and the final photo all use exactly that crop, so the outline the
 * user lines up with is the one that is measured.
 */
export const ASPECT = 3 / 4;

export function coverCrop(vw, vh, aspect = ASPECT) {
  if (vw / vh > aspect) {
    const sw = vh * aspect;
    return { sx: (vw - sw) / 2, sy: 0, sw, sh: vh };
  }
  const sh = vw / aspect;
  return { sx: 0, sy: (vh - sh) / 2, sw: vw, sh };
}

export function drawCrop(video, canvas, width, height) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { sx, sy, sw, sh } = coverCrop(video.videoWidth, video.videoHeight);
  canvas.width = width;
  canvas.height = height;
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
  return ctx;
}

export const canvasToBlob = (canvas, type, quality) =>
  new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/** The full-resolution photo, as the viewfinder framed it. */
export async function grabPhoto(video, name) {
  const { sw, sh } = coverCrop(video.videoWidth, video.videoHeight);
  const canvas = document.createElement("canvas");
  drawCrop(video, canvas, Math.round(sw), Math.round(sh));
  const blob = await canvasToBlob(canvas, "image/jpeg", 0.92);
  return new File([blob], name, { type: "image/jpeg" });
}
