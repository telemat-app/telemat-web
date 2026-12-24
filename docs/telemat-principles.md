# Telemat's interface principles

What the web and the Android app keep to, so that finding one's way is the same everywhere. Each came out of reported
bugs; check a change to the interface against them, and fix a bug by its principle rather than only where it was seen.

1. **The place is kept.** Going back, reloading and updating return to where one was: the tab, the filters, the archive.
   Only picking a tab changes the tab.
2. **What stands for something is offered only where it's there.** A messenger, an account or a community has a chip or
   tab in a list only if it has chats in that list: in the archive, archived ones. The exceptions are the messenger tabs
   outside the archive, which stay as the way into the messenger. What's standard always stays, in the same place: All,
   Matrix and Bots; Unread, People, Groups, Pinned and Mentions. It may lead to an empty list.
3. **A pick is seen and can be undone.** Whatever narrows the list is visible as picked, also when the rest is folded.
   One that is no longer offered is dropped, but only once the chats are loaded, as before that nothing is known.
4. **An empty list says what there's none of**, and has the way out: "No unread chats in the archive", "Show all archived
   chats".
5. **A number is what one finds.** A count covers the same chats as the list it leads to, and messages already read
   aren't in it. Where it would count something else, it isn't shown.
6. **One tap does one thing.** Expanding doesn't select, and what removes or deletes is away from what's tapped to look
   around.
7. **Nothing starts before it can.** Recording starts once the camera or microphone is allowed and running; until then
   the interface says what it waits for, and if it fails, why.
8. **What's there stays until the new is ready.** Reloading and updating keep the current screen, and an update is
   offered, not forced.
9. **What can be many is folded or scrolls in its own area**, like the communities, so that it never pushes the chats
   away.
10. **There's always a way back and up.** The way back stays in sight while the list scrolls, the phone's back button
    does the same, and a long list has a button to its top.

In the code of the web app, what the list shows is only in `apps/web/src/telemat/chatFilters.ts`, and
`apps/web/src/telemat/offered.ts` alone decides what is offered (2, 3). Don't keep a second copy of either in a component.
