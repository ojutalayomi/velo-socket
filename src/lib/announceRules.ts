/**
 * Who may have a saved group notice delivered. A group admin may ("X added Y", "X removed Y").
 * Someone who is no longer in the group may too: that is the notice that they left, which the API
 * saved as them a moment ago, and they are gone from the roster (and so from the admins) by then.
 * A current member who is not an admin may not.
 */
export function canAnnounce(sender: { isAdmin: boolean; isMember: boolean }): boolean {
  return sender.isAdmin || !sender.isMember;
}
