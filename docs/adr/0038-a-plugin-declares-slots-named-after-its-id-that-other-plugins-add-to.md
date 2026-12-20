# A plugin declares slots named after its id that other plugins add to

A plugin lists in its manifest the slots it renders (`"ivin": { "slots": ["<id>.<name>"] }`), each name starting with its id and a dot, so two plugins never declare the same slot, and a plugin that declares slots may not take one of the app's slot prefixes (`sidebar`, `tabBar`, `session`…) as its id. The declaring plugin types each slot's props by augmenting `SlotProps` from `@ivin/plugin-api/ui`. A contribution to a slot whose plugin is missing, off or failed shows nothing and logs nothing, because plugins declare no dependency on each other; a contribution to a slot that no active plugin can declare is written once to its plugin's log. A plugin's slot names and their props are its public API, as the app's are.

`useContributions(slot)` lists the contributions that show, after `order` and `replaces`, without their components; a plugin draws one through `<Slot only={id}>`, inside the same failure boundary as the whole slot.

## Considered options

- **Slot props declared in the manifest**: rejected because the types already come from the augmentation and the host does not check props at runtime.
- **`useContributions` returning the components**: rejected because rendering must go through the host's failure boundary.
- **An "exclusive slot" that draws one contribution**: rejected because `replaces` already lets one contribution hide another.
