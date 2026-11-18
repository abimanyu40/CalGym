const MAX_OUTPUT_BYTES = 1.9 * 1024 * 1024; // Keep safely under 2 MB API limit
const MAX_DIMENSION = 1280;

export async function compressMealImageToDataUrl(file: File): Promise<string> {
  const lowerName = file.name.toLowerCase();
  if (
    file.type === "image/heic" ||
    file.type === "image/heif" ||
    lowerName.endsWith(".heic") ||
    lowerName.endsWith(".heif")
  ) {
    throw new Error(
      "iPhone HEIC/HEIF format is not supported directly by browser canvas. In iOS Settings > Camera > Formats, choose Most Compatible (JPEG), or select a JPEG, PNG, or WebP photo."
    );
  }

  const hasImageExtension = /\.(jpe?g|png|webp)$/i.test(lowerName);
  if (!file.type.startsWith("image/") && !(file.type === "" && hasImageExtension)) {
    throw new Error("Please select a valid JPEG, PNG, or WebP image file.");
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error("Could not decode image file. Try another photo."));
      el.src = bitmapUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;

    if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
      const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser 2D canvas context is unavailable.");
    }

    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.82;
    let dataUrl = canvas.toDataURL("image/jpeg", quality);

    while (dataUrl.length * 0.75 > MAX_OUTPUT_BYTES && quality > 0.35) {
      quality -= 0.15;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
    }

    if (dataUrl.length * 0.75 > 2 * 1024 * 1024) {
      throw new Error(
        "Compressed photo still exceeds 2 MB. Please crop or select a smaller photo."
      );
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
