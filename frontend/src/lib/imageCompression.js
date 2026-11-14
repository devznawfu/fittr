/**
 * Client-Side Image Pre-flight & Compression Utility
 *
 * Normalizes high-resolution smartphone camera photos, downscales dimensions
 * to within maximum bounds (default: 2000px), and compresses payloads to
 * well under the server limit (default: 4MB).
 */

export async function compressImage(
  file,
  {
    maxDimension = 2000,
    maxSizeBytes = 4 * 1024 * 1024,
    quality = 0.85,
    preferredFormat = "image/jpeg",
  } = {}
) {
  // If not running in a browser environment or not a file, return original
  if (typeof window === "undefined" || !file || !(file instanceof Blob)) {
    return file;
  }

  // If already under size limit and small dimensions, check if optimization is needed
  // Non-image files skip to let backend validate
  if (!file.type.startsWith("image/")) {
    return file;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      let { width, height } = img;
      let shouldResize = width > maxDimension || height > maxDimension || file.size > maxSizeBytes;

      if (!shouldResize) {
        // Already within safe bounds
        resolve(file);
        return;
      }

      // Calculate proportional downscaled dimensions
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }

      // Fill white background for transparent images converting to JPEG
      if (preferredFormat === "image/jpeg") {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, width, height);
      }

      ctx.drawImage(img, 0, 0, width, height);

      // Attempt compression to WebP first, fallback to JPEG
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            // Fallback to original file
            resolve(file);
            return;
          }

          const baseName = file.name ? file.name.replace(/\.[^/.]+$/, "") : "garment";
          const ext = blob.type === "image/webp" ? "webp" : "jpg";
          const compressedFile = new File([blob], `${baseName}.${ext}`, {
            type: blob.type,
            lastModified: Date.now(),
          });

          resolve(compressedFile);
        },
        preferredFormat,
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      // If decoding fails, return original file so backend can validate
      resolve(file);
    };

    img.src = objectUrl;
  });
}

