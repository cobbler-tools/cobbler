// The id of a document's section in the read view (app/read-view.tsx), for links:
// /recipes/{id}/read#document-{id}. On its own, so the list in the browser can build the
// link without loading the read view's code.
export function readAnchor(documentId: string): string {
  return `document-${documentId}`;
}
