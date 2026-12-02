import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

const BUCKET = "profile-photos";
const MAX_SIDE = 640;

/** Shrinks any photo to a JPEG of at most 640 pixels, so uploads are small and fast. */
export async function shrinkToJpeg(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo (an image file).");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) throw new Error("That image could not be read. Try a different photo.");
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser cannot process images.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("Could not prepare the photo.");
  return blob;
}

/** Uploads the photo, then records it on the profile. Resolves to an error message, or null. */
export async function uploadMyPhoto(userId: string, photo: Blob): Promise<string | null> {
  const path = `${userId}/avatar.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, photo, { upsert: true, contentType: "image/jpeg", cacheControl: "0" });
  if (error) return "Could not upload the photo. Please try again.";
  const { error: saveError } = await supabase.rpc("set_my_photo", { p_path: path });
  return saveError ? saveError.message : null;
}

/** Temporary links (valid for 1 hour) to private photos, keyed by path. */
export function usePhotoUrls(paths: (string | null | undefined)[]) {
  const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))].sort();
  return useQuery({
    queryKey: ["photos", unique],
    enabled: unique.length > 0,
    staleTime: 50 * 60_000,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(unique, 3600);
      if (error) throw new Error(error.message);
      const urls: Record<string, string> = {};
      for (const item of data ?? []) {
        if (item.path && item.signedUrl) urls[item.path] = item.signedUrl;
      }
      return urls;
    },
  });
}

export function usePhotoUrl(path: string | null | undefined): string | null {
  const { data } = usePhotoUrls([path]);
  return path ? (data?.[path] ?? null) : null;
}
