import { Effect, PubSub, Stream, type Schema } from "effect"
import { PluginFetchFailed } from "@ivin/contracts/plugin-fetch"
import {
  callNotFound,
  PluginContentChanged,
  PluginNotFound,
  PluginNotInstalled,
  PluginRpcs,
  type ExternalPlugin,
  type ExternalPluginUpdate,
  type PluginFailure,
  type PluginStatus,
  type PluginOnlyIn,
  type ProjectPlugins,
  type UserPlugin,
} from "@ivin/contracts/plugin"

export const fakePluginSlice = () => {
  const pluginMethods = new Map<string, (args: Schema.Json) => Promise<Schema.Json | void>>()
  const userPlugins: Array<UserPlugin> = []
  const builtinPlugins: Array<UserPlugin> = []
  const builtinPluginChanges = Effect.runSync(PubSub.unbounded<ReadonlyArray<UserPlugin>>())
  const laterPlugins = Effect.runSync(PubSub.unbounded<UserPlugin>())
  const pluginFailures: Array<PluginFailure> = []
  const pluginStatuses: Array<PluginStatus> = []
  const projectPlugins: Array<ProjectPlugins> = []
  const projectPluginChanges = Effect.runSync(PubSub.unbounded<ReadonlyArray<ProjectPlugins>>())
  const publishProjectPlugins = () =>
    Effect.runSync(PubSub.publish(projectPluginChanges, [...projectPlugins]))
  const changeProject = (project: string, change: (state: ProjectPlugins) => ProjectPlugins) => {
    const at = projectPlugins.findIndex((state) => state.project === project)
    if (at !== -1) projectPlugins[at] = change(projectPlugins[at]!)
    publishProjectPlugins()
  }
  const pluginTrusts: Array<{ project: string; id: string; hash: string }> = []
  const externalPlugins: Array<ExternalPlugin> = []
  const externalPluginChanges = Effect.runSync(PubSub.unbounded<ReadonlyArray<ExternalPlugin>>())
  const publishExternalPlugins = () =>
    Effect.runSync(PubSub.publish(externalPluginChanges, [...externalPlugins]))
  const pluginInstalls: Array<{
    readonly url: string
    readonly path?: string | undefined
    readonly ref?: string | undefined
  }> = []
  const pluginInstallAnswers: Array<ExternalPlugin | PluginNotInstalled> = []
  const pluginUpdateAnswers: Array<ExternalPluginUpdate | PluginNotInstalled> = []
  const externalTrusts: Array<{ id: string; hash: string }> = []
  const pluginsOnlyIn: Array<PluginOnlyIn> = []
  const pluginsOnlyInChanges = Effect.runSync(PubSub.unbounded<ReadonlyArray<PluginOnlyIn>>())
  const publishPluginsOnlyIn = () =>
    Effect.runSync(PubSub.publish(pluginsOnlyInChanges, [...pluginsOnlyIn]))
  const pluginSwitches: Array<{ id: string; enabled: boolean; project?: string }> = []
  const handlers = PluginRpcs.of({
    "plugin.list": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(laterPlugins), (subscription) =>
          Stream.fromIterable([...userPlugins]).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
          ),
        ),
      ),
    "plugin.listBuiltin": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(builtinPluginChanges), (subscription) =>
          Stream.make([...builtinPlugins]).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
          ),
        ),
      ),
    "plugin.reportFailure": (failure: PluginFailure) =>
      Effect.sync(() => void pluginFailures.push(failure)),
    "plugin.lock": ({ id }) =>
      userPlugins.some((plugin) => plugin.id === id)
        ? Effect.void
        : Effect.fail(new PluginNotFound({ id })),
    "plugin.readLog": ({ id }: { id: string }) =>
      Effect.sync(() => pluginFailures.filter((f) => f.id === id).map((f) => f.reason)),
    "plugin.status": () => Effect.sync(() => [...pluginStatuses]),
    "plugin.agentInstructions": () => Effect.succeed(""),
    "plugin.methods": () =>
      Effect.sync(() =>
        [...pluginMethods.keys()].toSorted().map((method) => ({
          method,
          plugin: method.split(".")[0] ?? method,
          description: null,
          agentTool: false,
        })),
      ),
    "plugin.callMethod": ({ method, args }: { method: string; args: Schema.Json }) => {
      const handler = pluginMethods.get(method)
      return handler === undefined
        ? Effect.fail(callNotFound(method))
        : Effect.promise(async () => (await handler(args)) ?? null)
    },
    "plugin.run": ({ method }: { method: string }) => Effect.fail(callNotFound(method)),
    "plugin.callTool": ({ method }: { method: string }) => Effect.fail(callNotFound(method)),
    "plugin.fetch": () => Effect.fail(new PluginFetchFailed({ reason: "No network in tests." })),
    "plugin.setWindowVisible": () => Effect.void,
    "plugin.reportContributions": () => Effect.void,
    "plugin.spec": () =>
      Effect.sync(() => ({
        plugins: [...pluginStatuses],
        slots: [],
        methods: [],
        types: null,
      })),
    "plugin.reload": ({ id }) =>
      userPlugins.some((plugin) => plugin.id === id)
        ? Effect.succeed({
            id,
            name: id,
            source: "user" as const,
            ui: "active" as const,
            server: "none" as const,
          })
        : Effect.fail(new PluginNotFound({ id })),
    "plugin.check": ({ id }) =>
      userPlugins.some((plugin) => plugin.id === id)
        ? Effect.succeed([])
        : Effect.fail(new PluginNotFound({ id })),
    "plugin.create": ({ id }) => Effect.succeed(`~/.ivin/plugins/${id}`),
    "plugin.setEnabled": ({ id, enabled, project }) =>
      Effect.sync(
        () => void pluginSwitches.push({ id, enabled, ...(project !== undefined && { project }) }),
      ),
    "plugin.onlyIn": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(pluginsOnlyInChanges), (subscription) =>
          Stream.make([...pluginsOnlyIn]).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
          ),
        ),
      ),
    "plugin.projectPlugins": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(projectPluginChanges), (subscription) =>
          Stream.make([...projectPlugins]).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
          ),
        ),
      ),
    "plugin.trust": ({ project, id, hash }) =>
      Effect.suspend((): Effect.Effect<void, PluginNotFound | PluginContentChanged> => {
        const plugin = projectPlugins
          .find((state) => state.project === project)
          ?.plugins.find((candidate) => candidate.id === id)
        if (plugin === undefined) return Effect.fail(new PluginNotFound({ id }))
        if (plugin.hash !== hash) return Effect.fail(new PluginContentChanged({ id }))
        pluginTrusts.push({ project, id, hash })
        changeProject(project, (state) => ({
          ...state,
          plugins: state.plugins.map((candidate) =>
            candidate.id === id
              ? { ...candidate, state: "trusted" as const, files: [], diff: "" }
              : candidate,
          ),
        }))
        return Effect.void
      }),
    "plugin.setFullTrust": ({ project, enabled }) =>
      Effect.sync(() =>
        changeProject(project, (state) => ({
          ...state,
          fullTrust: enabled,
          // Full trust takes the files on disk, but never a change to the permissions.
          plugins: enabled
            ? state.plugins.map((plugin) =>
                plugin.permissionsChanged
                  ? plugin
                  : { ...plugin, state: "trusted" as const, files: [], diff: "" },
              )
            : state.plugins,
        })),
      ),
    "plugin.externalPlugins": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(externalPluginChanges), (subscription) =>
          Stream.make([...externalPlugins]).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
          ),
        ),
      ),
    "plugin.trustExternal": ({ id, hash }) =>
      Effect.suspend((): Effect.Effect<void, PluginNotFound | PluginContentChanged> => {
        const at = externalPlugins.findIndex((candidate) => candidate.id === id)
        if (at === -1) return Effect.fail(new PluginNotFound({ id }))
        if (externalPlugins[at]!.hash !== hash) return Effect.fail(new PluginContentChanged({ id }))
        externalTrusts.push({ id, hash })
        externalPlugins[at] = { ...externalPlugins[at]!, state: "trusted", files: [], diff: "" }
        publishExternalPlugins()
        return Effect.void
      }),
    "plugin.install": (request) =>
      Effect.suspend(() => {
        pluginInstalls.push(request)
        const answer = pluginInstallAnswers.shift()
        if (answer === undefined) return Effect.die("The test gave no answer to plugin.install.")
        if (answer instanceof PluginNotInstalled) return Effect.fail(answer)
        externalPlugins.push(answer)
        publishExternalPlugins()
        return Effect.succeed({ id: answer.id, name: answer.name, commit: answer.source.commit })
      }),
    "plugin.update": ({ id }) =>
      Effect.suspend(
        (): Effect.Effect<ExternalPluginUpdate, PluginNotFound | PluginNotInstalled> => {
          const answer = pluginUpdateAnswers.shift()
          if (answer === undefined) return Effect.fail(new PluginNotFound({ id }))
          return answer instanceof PluginNotInstalled ? Effect.fail(answer) : Effect.succeed(answer)
        },
      ),
    "plugin.uninstall": ({ id }) =>
      Effect.suspend(() => {
        const at = externalPlugins.findIndex((plugin) => plugin.id === id)
        if (at === -1) return Effect.fail(new PluginNotFound({ id }))
        externalPlugins.splice(at, 1)
        const status = pluginStatuses.findIndex((plugin) => plugin.id === id)
        if (status !== -1) pluginStatuses.splice(status, 1)
        publishExternalPlugins()
        return Effect.void
      }),
    "plugin.markChangesSeen": ({ project }) =>
      Effect.sync(() =>
        changeProject(project, (state) => ({
          ...state,
          changes: state.changes.map((change) => ({ ...change, seen: true })),
        })),
      ),
  })
  return {
    group: PluginRpcs,
    handlers,
    controls: {
      userPlugins,
      builtinPlugins,
      // Streams `builtinPlugins` again, as after one is turned on or off.
      publishBuiltinPlugins: () =>
        void Effect.runSync(PubSub.publish(builtinPluginChanges, [...builtinPlugins])),
      // Streams one more plugin to `plugin.list`, as the server does once its dependencies install.
      addUserPlugin: (plugin: UserPlugin) =>
        void Effect.runSync(PubSub.publish(laterPlugins, plugin)),
      pluginFailures,
      pluginStatuses,
      // What `plugin.projectPlugins` streams; `plugin.trust`, `setFullTrust` and `markChangesSeen` change it as the server would.
      projectPlugins,
      // Streams `projectPlugins` again, as after a change to a project's plugin files.
      publishProjectPlugins,
      pluginTrusts,
      // What `plugin.externalPlugins` streams; `plugin.trustExternal` marks one trusted and records it in `externalTrusts`.
      externalPlugins,
      externalTrusts,
      // Each `plugin.install` call, in order, and what the next ones answer: the plugin installed, or the failure.
      pluginInstalls,
      pluginInstallAnswers,
      pluginUpdateAnswers,
      // What `plugin.onlyIn` streams; `publishPluginsOnlyIn` streams it again after a change.
      pluginsOnlyIn,
      publishPluginsOnlyIn,
      // Each `plugin.setEnabled` call, in order.
      pluginSwitches,
      // The methods `plugin.callMethod` answers, by full id; any other is not found.
      pluginMethods,
    },
  }
}
