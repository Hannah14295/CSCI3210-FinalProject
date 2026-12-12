interface FavoriteButtonProps {
  title: string;
  favorite: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export function FavoriteButton({ title, favorite, disabled, onClick }: FavoriteButtonProps) {
  const label = favorite ? `Remove ${title} from favorites` : `Add ${title} to favorites`;
  return (
    <button
      type="button"
      className={`button subtle favorite-button${favorite ? ' is-favorite' : ''}`}
      aria-label={label}
      title={label}
      aria-pressed={favorite}
      disabled={disabled}
      onClick={onClick}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill={favorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="m12 3 2.8 5.7 6.3.9-4.55 4.45 1.08 6.28L12 17.36l-5.63 2.97 1.08-6.28L2.9 9.6l6.3-.9L12 3Z" />
      </svg>
      {favorite ? 'Favorited' : 'Favorite'}
    </button>
  );
}
