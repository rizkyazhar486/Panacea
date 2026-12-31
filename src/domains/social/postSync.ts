// What the feed says about a post when the server did not take a change. The feed updates at once and talks to the server
// afterwards; without this a failed share looked published, and a failed delete looked deleted while others still saw the post.
export type PostSyncProblem = 'not-shared' | 'not-deleted' | 'not-updated'
type Synced = { id: string; at: string; syncProblem?: PostSyncProblem }

/** 403 and 404 mean the server holds no such post of this person, so there is nothing left there to delete or change. */
const nothingOnServer = (error: unknown) => {
  const status = (error as { status?: unknown } | null)?.status
  return status === 403 || status === 404
}
const mark = <P extends Synced>(posts: P[], id: string, syncProblem: PostSyncProblem | undefined): P[] =>
  posts.map((p) => (p.id === id && p.syncProblem !== syncProblem ? { ...p, syncProblem } : p))

export const afterShare = <P extends Synced>(posts: P[], localId: string, serverId: string): P[] =>
  posts.map((p) => (p.id === localId ? { ...p, id: serverId, syncProblem: undefined } : p))
export const afterFailedShare = <P extends Synced>(posts: P[], id: string): P[] => mark(posts, id, 'not-shared')

/** The post comes back with the reason, because other people can still see it. */
export function afterFailedDelete<P extends Synced>(posts: P[], removed: P | undefined, error: unknown): P[] {
  if (!removed || nothingOnServer(error)) return posts
  const back: P = { ...removed, syncProblem: 'not-deleted' }
  return posts.some((p) => p.id === back.id) ? mark(posts, back.id, 'not-deleted')
    : [back, ...posts].sort((a, b) => (a.at < b.at ? 1 : -1))
}
export const afterUpdate = <P extends Synced>(posts: P[], id: string): P[] =>
  posts.map((p) => (p.id === id && p.syncProblem === 'not-updated' ? { ...p, syncProblem: undefined } : p))
export const afterFailedUpdate = <P extends Synced>(posts: P[], id: string, error: unknown): P[] =>
  nothingOnServer(error) ? posts : posts.map((p) => (p.id === id && !p.syncProblem ? { ...p, syncProblem: 'not-updated' } : p))

export const POST_SYNC_TEXT: Record<PostSyncProblem, string> = {
  'not-shared': 'Only on this device. It did not reach the server, so nobody else can see it.',
  'not-deleted': 'Not deleted. The server did not answer, so others can still see this post. Delete it again to retry.',
  'not-updated': 'Your last change is only on this device. Others still see the earlier version.',
}
