import { Clock3 } from 'lucide-react';
import { strings } from '../../../constants/strings';
import type { CollectionSort } from '../../../utils/collectionSort';

const LABELS: Record<CollectionSort, string> = {
  custom: strings.library.sortCustom,
  recent: strings.library.favoritesSortRecent,
  title: strings.library.favoritesSortTitle,
  artist: strings.library.favoritesSortArtist,
};

/**
 * The column head shared by Favorites and user playlists: Sort on the left, then Duration and
 * Date added over their columns. It uses the rows' own grid, so the headings sit exactly above.
 */
export function NoirCollectionToolbar({
  sort,
  options,
  onSort,
}: {
  sort: CollectionSort;
  options: CollectionSort[];
  onSort: (sort: CollectionSort) => void;
}) {
  return (
    <div className="noir-collection-toolbar noir-song-grid noir-track-row--unranked noir-track-row--with-duration noir-track-row--with-added">
      <label className="noir-favorites-sort">
        <span className="noir-favorites-sort-label">{strings.library.favoritesSortLabel}</span>
        <select
          value={sort}
          onChange={(e) => onSort(e.target.value as CollectionSort)}
          className="noir-favorites-sort-select noir-focus-ring"
          aria-label={strings.library.favoritesSortLabel}
        >
          {options.map((option) => (
            <option key={option} value={option}>
              {LABELS[option]}
            </option>
          ))}
        </select>
      </label>
      <span className="noir-collection-toolbar-heading" aria-label={strings.library.durationHeading}>
        <Clock3 className="ml-auto h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
      </span>
      <span className="noir-collection-toolbar-heading">{strings.library.favoritesDateAdded}</span>
      <span aria-hidden />
    </div>
  );
}
