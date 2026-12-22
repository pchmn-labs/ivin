import { Button, ErrorMessage, Icon, IconButton } from "@ivin/kit";
import type { UiPlugin } from "@ivin/plugin-api/ui";
import { inUse } from "../src/prototype/model.ts";
import { Groups, Row, Spinner, Split } from "./split.tsx";
import { useDialog, type DialogModel } from "./use-dialog.ts";
import "./variants.css";

export interface Variant {
  readonly name: string;
  readonly activate: UiPlugin;
}

const NOT_FETCHED = "Could not reach origin. Branches merged since the last fetch may be missing.";

const statusOf = ({ origin, age }: DialogModel) =>
  origin === "fetching"
    ? "Fetching origin…"
    : origin === "failed"
      ? "Origin not reached"
      : `Updated ${age}`;

function Title() {
  const model = useDialog();
  const fetching = model.origin === "fetching";
  return (
    <Split
      model={model}
      above={
        model.origin === "failed" && <ErrorMessage message={NOT_FETCHED} onRetry={model.refresh} />
      }
      corner={
        // Retry, in the message, takes its place.
        model.origin !== "failed" && (
          <div className="wt-corner">
            <span className="wt-status" role="status">
              {statusOf(model)}
            </span>
            {fetching ? (
              <span className="wt-spinner">
                <Spinner />
              </span>
            ) : (
              <IconButton icon="restart" label="Refresh" size="sm" onClick={model.refresh} />
            )}
          </div>
        )
      }
    >
      <Groups
        model={model}
        row={(w) => {
          const kept = model.kept.get(w.id);
          return (
            <Row
              key={w.id}
              model={model}
              w={w}
              below={
                kept && (
                  <div className="wt-below">
                    <ErrorMessage message={kept.full} />
                  </div>
                )
              }
            />
          );
        }}
      />
    </Split>
  );
}

const Problem = ({ text }: { text: string }) => (
  <span className="wt-problem">
    <Icon name="circle-alert" size={12} />
    {text}
  </span>
);

function List() {
  const model = useDialog();
  const fetching = model.origin === "fetching";
  const failed = model.origin === "failed";
  // Those that can be deleted again come first.
  const kept = model.list
    .filter((w) => model.kept.has(w.id))
    .toSorted((a, b) => Number(inUse(a)) - Number(inUse(b)));
  return (
    <Split
      model={model}
      listHead={
        <div className="wt-bar" data-failed={failed || undefined}>
          <span className="wt-bar__icon">
            {fetching ? <Spinner /> : <Icon name={failed ? "circle-alert" : "check"} size={14} />}
          </span>
          <span className="wt-bar__text" role="status">
            {failed ? "Origin not reached: merges may be missing" : statusOf(model)}
          </span>
          <Button size="sm" variant="ghost" disabled={fetching} onClick={model.refresh}>
            {failed ? "Retry" : "Refresh"}
          </Button>
        </div>
      }
      notice={
        model.detail &&
        model.kept.has(model.detail.id) && (
          <ErrorMessage message={model.kept.get(model.detail.id)!.full} />
        )
      }
    >
      {kept.length > 0 && (
        <section>
          <h2 className="proto-sort__label">
            Not deleted <span className="proto-faint">{kept.length}</span>
          </h2>
          {kept.map((w) => (
            <Row
              key={w.id}
              model={model}
              w={w}
              why={<Problem text={model.kept.get(w.id)!.short} />}
            />
          ))}
        </section>
      )}
      <Groups
        model={model}
        skip={(w) => model.kept.has(w.id)}
        row={(w) => <Row key={w.id} model={model} w={w} />}
      />
    </Split>
  );
}

function Footer() {
  const model = useDialog();
  const fetching = model.origin === "fetching";
  return (
    <Split
      model={model}
      footer={
        <span className="wt-footer">
          <Button variant="secondary" disabled={fetching} onClick={model.refresh}>
            {fetching ? <Spinner /> : <Icon name="restart" size={14} />}
            Refresh
          </Button>
          <span
            className="wt-status"
            role="status"
            data-failed={model.origin === "failed" || undefined}
          >
            {statusOf(model)}
          </span>
        </span>
      }
      notice={
        model.detail &&
        model.kept.has(model.detail.id) && (
          <ErrorMessage message={model.kept.get(model.detail.id)!.full} />
        )
      }
    >
      <Groups
        model={model}
        row={(w) => {
          const kept = model.kept.get(w.id);
          return (
            <Row
              key={w.id}
              model={model}
              w={w}
              {...(kept && { why: <Problem text={kept.short} /> })}
            />
          );
        }}
      />
    </Split>
  );
}

export const VARIANTS: ReadonlyArray<Variant> = [
  { name: "Title", activate: (ctx) => ctx.slots.add("composer.above", Title, { name: "title" }) },
  { name: "List", activate: (ctx) => ctx.slots.add("composer.above", List, { name: "list" }) },
  {
    name: "Footer",
    activate: (ctx) => ctx.slots.add("composer.above", Footer, { name: "footer" }),
  },
];
