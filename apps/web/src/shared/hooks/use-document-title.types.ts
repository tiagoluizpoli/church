export interface DocumentTitleClaim {
  name: string;
  /** `shell` is a page inside the app shell; `state` is an error or refusal, over both. */
  rank: 'page' | 'shell' | 'state';
}

export interface UseDocumentTitleInput {
  name: string | null;
  rank?: DocumentTitleClaim['rank'];
}
