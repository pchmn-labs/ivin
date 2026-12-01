import {
  createContext,
  memo,
  useContext,
  useRef,
  type ComponentProps,
  type ComponentType,
} from "react"
import ReactMarkdown, { type Components, type ExtraProps, type UrlTransform } from "react-markdown"
import remarkGfm from "remark-gfm"
import { CopyButton } from "../copy-button/copy-button.tsx"
import "./markdown.css"
import { extendBlocks, splitBlocks } from "../../../modules/transcript/rules/split-blocks.ts"

export interface MarkdownLinkRendering {
  readonly component: ComponentType<ComponentProps<"a">>
  readonly urlTransform: UrlTransform
  // Inside a code block, `useInCodeBlock` is true.
  readonly code?: ComponentType<ComponentProps<"code"> & ExtraProps>
  readonly img?: ComponentType<ComponentProps<"img"> & ExtraProps>
}

interface BlockProps {
  readonly source: string
  readonly linkRendering: MarkdownLinkRendering | undefined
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
      <table {...props} />
    </div>
  )
}

const blockComponents: Components = { pre: MarkdownCode, table: MarkdownTable }

const Block = memo(function Block({ source, linkRendering }: BlockProps) {
  const components: Components = linkRendering
    ? {
        ...blockComponents,
        a: linkRendering.component,
        ...(linkRendering.code && { code: linkRendering.code }),
        ...(linkRendering.img && { img: linkRendering.img }),
      }
    : blockComponents
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={components}
      {...(linkRendering && { urlTransform: linkRendering.urlTransform })}
    >
      {source}
    </ReactMarkdown>
  )
})

// `linkRendering` keeps its identity across renders, or every block renders again.
export function Markdown({
  text,
  linkRendering,
}: {
  text: string
  linkRendering?: MarkdownLinkRendering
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
        <Block key={index} source={source} linkRendering={linkRendering} />
      ))}
    </div>
  )
}
