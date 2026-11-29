/**
 * The two people in a follow or unfollow, as the other side will see them: an id and a username,
 * both read from the database. Whatever else the client put in its message (a name, a picture, a
 * line of text for the toast) is dropped, so it cannot show up on someone else's screen.
 */
export type FollowParty = { _id: string; username: string };

export const followParty = (id: string, user: { username?: unknown } | null | undefined): FollowParty => ({
  _id: id,
  username: typeof user?.username === 'string' ? user.username : '',
});
