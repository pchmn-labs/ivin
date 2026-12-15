import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { ProjectDefaults } from "./harness.ts"

export const ProjectIconMediaType = Schema.Literals([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
])
export type ProjectIconMediaType = typeof ProjectIconMediaType.Type

const HueIndex = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 5 }))

// What the user chose to show for the project; a field left out keeps the name's creature or hue.
// `shown` is the name's first letter or the image in place of the creature; the image stays kept
// while another is shown, and its `version` changes with each image so a client can cache by it.
export const ProjectIcon = Schema.Struct({
  seed: Schema.optionalKey(Schema.Int),
  hue: Schema.optionalKey(HueIndex),
  shown: Schema.optionalKey(Schema.Literals(["letter", "image"])),
  image: Schema.optionalKey(
    Schema.Struct({ version: Schema.Int, mediaType: ProjectIconMediaType }),
  ),
})
export type ProjectIcon = typeof ProjectIcon.Type

// `path` is the folder, or the `.code-workspace` file; `folders` are its project folders, read from
// that file each time, in its order.
export const Project = Schema.Struct({
  path: Schema.String,
  name: Schema.String,
  lastOpenedAt: Schema.DateTimeUtcFromMillis,
  folders: Schema.Array(Schema.String),
  workspace: Schema.Boolean,
  icon: Schema.optionalKey(ProjectIcon),
})
export type Project = typeof Project.Type

export const OpenProjects = Schema.Struct({
  projects: Schema.Array(Project),
  selectedPath: Schema.NullOr(Schema.String),
})
export type OpenProjects = typeof OpenProjects.Type

export class ProjectNotOpen extends Schema.TaggedError<ProjectNotOpen>()("ProjectNotOpen", {
  path: Schema.String,
}) {}

// No project was ever opened at this path.
export class ProjectNotFound extends Schema.TaggedError<ProjectNotFound>()("ProjectNotFound", {
  path: Schema.String,
}) {}

// The folder is in no trusted project, and the call did not carry the user's trust.
// `folders`: the project folders of a workspace that are not trusted yet.
export class ProjectNotTrusted extends Schema.TaggedError<ProjectNotTrusted>()(
  "ProjectNotTrusted",
  { path: Schema.String, folders: Schema.optionalKey(Schema.Array(Schema.String)) },
) {}

// The `.code-workspace` file cannot be read, or lists no folder.
export class WorkspaceUnreadable extends Schema.TaggedError<WorkspaceUnreadable>()(
  "WorkspaceUnreadable",
  { path: Schema.String },
) {}

export class ProjectIconRejected extends Schema.TaggedError<ProjectIconRejected>()(
  "ProjectIconRejected",
  { reason: Schema.Literals(["type", "too-large", "unreadable"]) },
) {}

export const ProjectIconChange = Schema.Union([
  // A creature drawn from `seed` in `hue`; a field left out keeps the project's current one.
  // Shown in place of the letter or the image, which is kept.
  Schema.Struct({
    kind: Schema.Literal("creature"),
    seed: Schema.optionalKey(Schema.Int),
    hue: Schema.optionalKey(HueIndex),
  }),
  // The name's first letter in `hue`, or in the current hue, shown in place of the creature or the image.
  Schema.Struct({ kind: Schema.Literal("letter"), hue: Schema.optionalKey(HueIndex) }),
  // The image in the file at `file`, copied into ivin's data folder; without `file`, the image
  // already kept. Fails with ProjectIconRejected "unreadable" when there is none.
  Schema.Struct({ kind: Schema.Literal("image"), file: Schema.optionalKey(Schema.String) }),
  // The creature and hue the name gives, and no image.
  Schema.Struct({ kind: Schema.Literal("reset") }),
])
export type ProjectIconChange = typeof ProjectIconChange.Type

export const ProjectRpcs = RpcGroup.make(
  // Opens the folder at the end of the list, or keeps its place if already open, and selects it.
  // `trust` records the user's trust in the folder first.
  Rpc.make("project.open", {
    payload: { path: Schema.String, trust: Schema.optionalKey(Schema.Boolean) },
    success: OpenProjects,
    error: Schema.Union([ProjectNotTrusted, WorkspaceUnreadable]),
  }),
  // Closes the project's tabs too; its sessions are kept.
  Rpc.make("project.close", {
    payload: { path: Schema.String },
    success: OpenProjects,
    error: ProjectNotOpen,
  }),
  Rpc.make("project.select", {
    payload: { path: Schema.String },
    success: OpenProjects,
    error: ProjectNotOpen,
  }),
  Rpc.make("project.list", { success: OpenProjects }),
  Rpc.make("project.setIcon", {
    payload: { path: Schema.String, change: ProjectIconChange },
    success: OpenProjects,
    error: Schema.Union([ProjectNotFound, ProjectIconRejected]),
  }),
  Rpc.make("project.getIconImage", {
    payload: { path: Schema.String },
    success: Schema.String,
    error: Schema.Union([ProjectNotFound, ProjectIconRejected]),
  }),
  // The harness and run options a new session of the project takes over the settings' defaults.
  Rpc.make("project.getDefaults", {
    payload: { path: Schema.String },
    success: ProjectDefaults,
    error: ProjectNotFound,
  }),
  Rpc.make("project.setDefaults", {
    payload: { path: Schema.String, defaults: ProjectDefaults },
    success: ProjectDefaults,
    error: ProjectNotFound,
  }),
)
