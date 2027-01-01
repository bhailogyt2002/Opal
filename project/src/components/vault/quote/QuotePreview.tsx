type Props = { html: string };

export default function QuotePreview({ html }: Props) {
  return (
    <div className="vault-editor__preview flex h-full min-h-[70vh] w-full flex-col overflow-auto rounded-2xl border border-white/15 bg-slate-950 p-3 sm:p-4 shadow-lg">
      <iframe
        title="Document preview"
        srcDoc={html}
        sandbox="allow-scripts"
        className="h-full min-h-[68vh] w-full min-w-[680px] rounded-lg bg-white shadow-md"
      />
    </div>
  );
}