export type LibrarySort = 'newest' | 'oldest' | 'model' | 'type';
export const librarySortOptions: [LibrarySort, string][] = [
  ['newest','Newest first'], ['oldest','Oldest first'], ['model','By model · newest first'], ['type','By media type · newest first'],
];
export function sortLibrary<T>(items: readonly T[], sort: LibrarySort, describe: (item:T) => {date:string; model?:string; type:string}): T[] {
  const time = (date:string) => Date.parse(date) || 0;
  return items.map(item => ({item,...describe(item)})).sort((a,b) => {
    const group = sort === 'model' ? (a.model || 'ZZZ (Not generated)').localeCompare(b.model || 'ZZZ (Not generated)')
      : sort === 'type' ? a.type.localeCompare(b.type) : 0;
    return group || (sort === 'oldest' ? time(a.date)-time(b.date) : time(b.date)-time(a.date));
  }).map(({item}) => item);
}
