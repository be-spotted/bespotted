// The views the map shell hosts over the map, one file each in this folder.
// A screen package replaces the body and the context type of its own slot
// file and wires its data in MapScreen; the shell (MapScreenView, PortalHost,
// FeedSection, the top bar) does not change. Every slot's header back arrow
// calls ctx.goBack, the same one step as hardware Back.
//
// The context a slot component takes, read from the component itself.
export type SlotContext<Slot extends (props: { ctx: never }) => unknown> = Parameters<Slot>[0]["ctx"];
