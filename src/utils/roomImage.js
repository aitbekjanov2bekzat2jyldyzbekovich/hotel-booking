import roomPhoto from "../assets/room-photo.webp";

export const roomImageFallback = roomPhoto;

export function getRoomImageUrl(value) {
  if (typeof value !== "string") return "";

  const image = value.trim();
  const driveThumbnailPrefix = "https://drive.google.com/thumbnail?";
  if (!image.startsWith(driveThumbnailPrefix)) return image;

  const params = new URLSearchParams(image.slice(driveThumbnailPrefix.length));
  const id = params.get("id");
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return image;

  const size = params.get("sz");
  const thumbnailSize = size && /^w\d+$/.test(size) ? size : "w1200";

  return `https://lh3.googleusercontent.com/d/${id}=${thumbnailSize}`;
}
