export const listingManagementPath = "/my-listings";
export const createListingPath = `${listingManagementPath}/new`;
export const editListingRoute = `${listingManagementPath}/:listingId/edit`;
export const listingDetailRoute = "/listings/:listingId";

export function listingDetailPath(id: string) {
  return `/listings/${encodeURIComponent(id)}`;
}

export function editListingPath(id: string) {
  return `${listingManagementPath}/${encodeURIComponent(id)}/edit`;
}
