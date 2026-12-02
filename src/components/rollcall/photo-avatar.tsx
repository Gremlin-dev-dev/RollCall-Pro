type Props = { url: string | null; name: string; size?: "sm" | "md" | "lg"; onClick?: (() => void) | undefined };

/** A round-cornered photo, or the person's initials when there is no photo. */
export function PhotoAvatar({ url, name, size = "md", onClick }: Props) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "?";
  const content = url ? <img src={url} alt={`Photo of ${name}`} /> : <span aria-hidden="true">{initials}</span>;
  const className = `rc-avatar rc-avatar-${size}`;

  if (onClick && url) {
    return (
      <button type="button" className={className} onClick={onClick} aria-label={`View photo of ${name}`}>
        {content}
      </button>
    );
  }
  return <span className={className}>{content}</span>;
}
