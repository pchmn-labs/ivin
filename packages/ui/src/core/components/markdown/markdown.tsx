import {
  createContext,
  memo,
  useContext,
  useRef,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from "react"
import ReactMarkdown, { type Components, type ExtraProps, type UrlTransform } from "react-markdown"
import remarkGfm from "remark-gfm"
import { CopyButton } from "../copy-button/copy-button.tsx"
import "./markdown.css"
import { extendBlocks, splitBlocks } from "../../../modules/transcript/rules/split-blocks.ts"
import {
  REFERENCE_PROPERTY,
  rehypeTextReferences,
} from "../../../modules/transcript/rules/text-references.ts"

export interface MarkdownLinkRendering {
  readonly component: ComponentType<ComponentProps<"a">>
  readonly urlTransform: UrlTransform
  // Inside a code block, `useInCodeBlock` is true.
  readonly code?: ComponentType<ComponentProps<"code"> & ExtraProps>
  readonly img?: ComponentType<ComponentProps<"img"> & ExtraProps>
}

export interface MarkdownTextReferences {
  readonly patterns: ReadonlyArray<RegExp>
  // Draws a match of `patterns[index]`; `fallback` is the link a bare URL was.
  readonly component: ComponentType<{
    readonly index: number
    readonly text: string
    readonly fallback?: ReactNode
  }>
}

interface BlockProps {
  readonly source: string
  readonly linkRendering: MarkdownLinkRendering | undefined
  readonly textReferences: MarkdownTextReferences | undefined
}

const InBlock = createContext(false)

export const useInCodeBlock = () => useContext(InBlock)

function MarkdownCode({ node: _node, ...props }: ComponentProps<"pre"> & ExtraProps) {
  const pre = useRef<HTMLPreElement>(null)
  return (
    <div className="iv-markdown__code">
      <InBlock.Provider value={true}>
        <pre {...props} ref={pre} />
      </InBlock.Provider>
      <CopyButton text={() => pre.current?.textContent ?? ""} />
    </div>
  )
}

function MarkdownTable({ node: _node, ...props }: ComponentProps<"table"> & ExtraProps) {
  return (
    <div className="iv-markdown__table">
      <div className="iv-markdown__table-scroll">
        <table {...props} />
      </div>
    </div>
  )
}

const blockComponents: Components = { pre: MarkdownCode, table: MarkdownTable }

type SpanComponent = ComponentType<ComponentProps<"span"> & ExtraProps>

type HastNode = NonNullable<ExtraProps["node"]>["children"][number]

const textOf = (node: HastNode): string =>
  node.type === "text" ? node.value : "children" in node ? node.children.map(textOf).join("") : ""

const referenceSpans = new WeakMap<MarkdownTextReferences, SpanComponent>()

// One component per `textReferences`, so a block that renders again keeps its chips mounted.
const referenceSpan = (references: MarkdownTextReferences): SpanComponent => {
  const known = referenceSpans.get(references)
  if (known !== undefined) return known
  const Reference = references.component
  const span = function ReferenceSpan({ node, ...props }: ComponentProps<"span"> & ExtraProps) {
    const index = node?.properties[REFERENCE_PROPERTY]
    if (typeof index !== "number" || node === undefined) return <span {...props} />
    return typeof props.children === "string" ? (
      <Reference index={index} text={props.children} />
    ) : (
      <Reference index={index} text={textOf(node)} fallback={props.children} />
    )
  }
  referenceSpans.set(references, span)
  return span
}

const Block = memo(function Block({ source, linkRendering, textReferences }: BlockProps) {
  const references = textReferences !== undefined && textReferences.patterns.length > 0
  const components: Components = {
    ...blockComponents,
    ...(linkRendering && { a: linkRendering.component }),
    ...(linkRendering?.code && { code: linkRendering.code }),
    ...(linkRendering?.img && { img: linkRendering.img }),
    ...(references && { span: referenceSpan(textReferences) }),
  }
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      {...(references && {
        rehypePlugins: [[rehypeTextReferences, textReferences.patterns]],
      })}
      components={components}
      {...(linkRendering && { urlTransform: linkRendering.urlTransform })}
    >
      {source}
    </ReactMarkdown>
  )
})

// `linkRendering` and `textReferences` keep their identity across renders, or every block renders again.
export function Markdown({
  text,
  linkRendering,
  textReferences,
}: {
  text: string
  linkRendering?: MarkdownLinkRendering
  textReferences?: MarkdownTextReferences
}) {
  const previous = useRef<{ text: string; blocks: ReadonlyArray<string> }>({
    text: "",
    blocks: [],
  })
  const blocks =
    previous.current.text === text
      ? previous.current.blocks
      : previous.current.blocks.length === 0
        ? splitBlocks(text)
        : extendBlocks(previous.current, text)
  previous.current = { text, blocks }
  return (
    <div className="iv-markdown">
      {blocks.map((source, index) => (
        <Block
          key={index}
          source={source}
          linkRendering={linkRendering}
          textReferences={textReferences}
        />
      ))}
    </div>
  )
}
