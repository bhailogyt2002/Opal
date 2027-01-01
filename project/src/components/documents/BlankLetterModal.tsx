import React, { useMemo, useRef, useState } from "react";

type LangDir = "ltr" | "rtl";

export interface LetterheadState {
  refNo: string;
  date: string;
  recipientEn: string;
  recipientAr: string;
  headingEn: string;
  headingAr: string;
  bodyHtml: string;
  bodyHtmlAr: string;
  bodyDir: LangDir;
  noStamp: boolean;
  page1HeaderUrl: string;
  page2HeaderUrl: string;
  signatureUrl: string;
  stampUrl: string;
}

const DEFAULT_STATE: LetterheadState = {
  refNo: "AS/LTR/2026/001",
  date: "2026-12-20",
  recipientEn: "",
  recipientAr: "",
  headingEn: "",
  headingAr: "",
  bodyHtml: "",
  bodyHtmlAr: "",
  bodyDir: "ltr",
  noStamp: false,
  page1HeaderUrl: "",
  page2HeaderUrl: "",
  signatureUrl: "",
  stampUrl: "",
};

interface Props {
  onClose?: () => void;
  onSaveDraft?: (data: LetterheadState) => void;
  defaultLogoUrl?: string;
}

export const BlankLetterheadEditor: React.FC<Props> = ({
  onClose,
  onSaveDraft,
  defaultLogoUrl,
}) => {
  const [form, setForm] = useState<LetterheadState>({
    ...DEFAULT_STATE,
    page1HeaderUrl: defaultLogoUrl || "",
  });
  const [zoom, setZoom] = useState<number>(0.62);
  const editorEnRef = useRef<HTMLDivElement | null>(null);
  const editorArRef = useRef<HTMLDivElement | null>(null);

  const updateField = <K extends keyof LetterheadState>(
    key: K,
    value: LetterheadState[K]
  ) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    key: "page1HeaderUrl" | "page2HeaderUrl" | "signatureUrl" | "stampUrl"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateField(key, reader.result);
        if (key === "stampUrl") updateField("noStamp", false);
      }
    };
    reader.readAsDataURL(file);
  };

  const execFmt = (
    target: "en" | "ar",
    command: string,
    value?: string
  ) => {
    const ref = target === "en" ? editorEnRef.current : editorArRef.current;
    if (ref) ref.focus();
    document.execCommand(command, false, value);
    if (target === "en" && editorEnRef.current) {
      updateField("bodyHtml", editorEnRef.current.innerHTML);
    }
    if (target === "ar" && editorArRef.current) {
      updateField("bodyHtmlAr", editorArRef.current.innerHTML);
    }
  };

  const formattedDate = useMemo(() => {
    if (!form.date) return "";
    const [y, m, d] = form.date.split("-");
    return y && m && d ? `${d}/${m}/${y}` : form.date;
  }, [form.date]);

  const handlePrintPdf = () => {
    window.print();
  };return (
    <div className="fixed inset-y-0 right-0 left-0 z-50 flex h-screen flex-col overflow-hidden bg-[#06111d] text-slate-100 lg:left-64">
      <header className="no-print flex shrink-0 items-center justify-between border-b border-slate-800 bg-[#081726] px-5 py-3">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-white">
            Blank Letterhead
          </h1>
          <p className="text-xs text-slate-400">
            Split-screen editor with live A4 preview (EN / AR)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSaveDraft?.(form)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            Save Draft
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300"
          >
            Print / PDF
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="ml-1 rounded-lg border border-slate-800 px-2.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              ✕
            </button>
          )}
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        <aside className="no-print h-full overflow-y-auto border-b border-slate-800 bg-[#071524] p-5 lg:col-span-5 lg:border-b-0 lg:border-r">
          <div className="space-y-5 pb-6">
            <section className="rounded-xl border border-slate-800 bg-[#0a1d30] p-4">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Document Details
              </h2>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Ref No.
                  </label>
                  <input
                    value={form.refNo}
                    onChange={(e) => updateField("refNo", e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#06111d] px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Date
                  </label>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(e) => updateField("date", e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#06111d] px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  placeholder="Recipient / To (English)"
                  value={form.recipientEn}
                  onChange={(e) => updateField("recipientEn", e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#06111d] px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
                />
                <input
                  dir="rtl"
                  placeholder="المرسل إليه (بالعربية)"
                  value={form.recipientAr}
                  onChange={(e) => updateField("recipientAr", e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#06111d] px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
                />
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  placeholder="Heading / Subject (English)"
                  value={form.headingEn}
                  onChange={(e) => updateField("headingEn", e.target.value)}
                  className="rounded-lg border border-amber-400/70 bg-[#06111d] px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
                />
                <input
                  dir="rtl"
                  placeholder="العنوان / الموضوع"
                  value={form.headingAr}
                  onChange={(e) => updateField("headingAr", e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#06111d] px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
                />
              </div>
            </section>

            <section className="rounded-xl border border-slate-800 bg-[#0a1d30] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Body (Manual)
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    updateField("bodyDir", form.bodyDir === "ltr" ? "rtl" : "ltr")
                  }
                  className="rounded border border-slate-700 px-2.5 py-1 text-xs hover:bg-slate-800"
                >
                  {form.bodyDir === "ltr" ? "Preview: EN First" : "Preview: AR First"}
                </button>
              </div>

              {/* English Body */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-300">
                    English Body
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => execFmt("en", "bold")}
                      className="rounded border border-slate-700 px-2 py-0.5 text-xs font-bold hover:bg-slate-800"
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => execFmt("en", "italic")}
                      className="rounded border border-slate-700 px-2 py-0.5 text-xs italic hover:bg-slate-800"
                    >
                      I
                    </button>
                    <button
                      type="button"
                      onClick={() => execFmt("en", "underline")}
                      className="rounded border border-slate-700 px-2 py-0.5 text-xs underline hover:bg-slate-800"
                    >
                      U
                    </button>
                  </div>
                </div>
                <div
                  ref={editorEnRef}
                  contentEditable
                  suppressContentEditableWarning
                  dir="ltr"
                  data-placeholder="Write English letter body..."
                  onInput={(e) =>
                    updateField("bodyHtml", (e.target as HTMLDivElement).innerHTML)
                  }
                  className="min-h-[130px] rounded-lg border border-slate-700 bg-[#06111d] p-3 text-sm leading-relaxed text-slate-100 outline-none focus:border-amber-400"
                />
              </div>

              {/* Arabic Body */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-300">
                    النص العربي (Arabic Body)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => execFmt("ar", "bold")}
                      className="rounded border border-slate-700 px-2 py-0.5 text-xs font-bold hover:bg-slate-800"
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => execFmt("ar", "italic")}
                      className="rounded border border-slate-700 px-2 py-0.5 text-xs italic hover:bg-slate-800"
                    >
                      I
                    </button>
                    <button
                      type="button"
                      onClick={() => execFmt("ar", "underline")}
                      className="rounded border border-slate-700 px-2 py-0.5 text-xs underline hover:bg-slate-800"
                    >
                      U
                    </button>
                  </div>
                </div>
                <div
                  ref={editorArRef}
                  contentEditable
                  suppressContentEditableWarning
                  dir="rtl"
                  data-placeholder="اكتب نص الخطاب بالعربية..."
                  onInput={(e) =>
                    updateField("bodyHtmlAr", (e.target as HTMLDivElement).innerHTML)
                  }
                  className="min-h-[130px] rounded-lg border border-slate-700 bg-[#06111d] p-3 text-sm leading-relaxed text-slate-100 outline-none focus:border-amber-400"
                />
              </div>
            </section>

            <section className="space-y-3 rounded-xl border border-slate-800 bg-[#0a1d30] p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Letterhead, Stamp & Signature
                </h2>
                <button
                  type="button"
                  onClick={() => updateField("noStamp", !form.noStamp)}
                  className={`rounded-md border px-2.5 py-1 text-xs ${
                    form.noStamp
                      ? "border-amber-400 text-amber-300"
                      : "border-slate-700 text-slate-300"
                  }`}
                >
                  {form.noStamp ? "No Stamp (Active)" : "Use Stamp"}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <UploadBox
                  label="Page 1 Header"
                  onChange={(e) => handleFileUpload(e, "page1HeaderUrl")}
                />
                <UploadBox
                  label="Page 2+ Header"
                  onChange={(e) => handleFileUpload(e, "page2HeaderUrl")}
                />
                <UploadBox
                  label="Digital Signature"
                  onChange={(e) => handleFileUpload(e, "signatureUrl")}
                />
                <UploadBox
                  label="Company Stamp"
                  onChange={(e) => handleFileUpload(e, "stampUrl")}
                />
              </div>
            </section>
          </div>
        </aside><main className="flex h-full min-h-0 flex-col overflow-hidden bg-[#050e18] lg:col-span-7">
          <div className="no-print flex shrink-0 items-center justify-between border-b border-slate-800/80 px-4 py-2 text-xs text-slate-400">
            <span>Live Preview (A4)</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.08).toFixed(2)))}
                className="rounded border border-slate-700 px-2 py-0.5 hover:bg-slate-800"
              >
                -
              </button>
              <span>{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.1, +(z + 0.08).toFixed(2)))}
                className="rounded border border-slate-700 px-2 py-0.5 hover:bg-slate-800"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex flex-1 justify-center overflow-auto p-5">
            <div
              style={{
                width: `${210 * zoom}mm`,
                minHeight: `${297 * zoom}mm`,
              }}
              className="shrink-0"
            >
              <div
                id="letterhead-print-sheet"
                style={{ transform: `scale(${zoom})`, transformOrigin: "top left" }}
                className="relative min-h-[297mm] w-[210mm] overflow-hidden bg-white text-slate-900 shadow-2xl"
              >
                {form.page1HeaderUrl && (
                  <img
                    src={form.page1HeaderUrl}
                    alt="Letterhead Header"
                    className="pointer-events-none absolute inset-0 h-full w-full object-fill"
                  />
                )}

                <div className="relative z-10 flex min-h-[297mm] flex-col justify-between px-12 pb-16 pt-64">
                  <div>
                    {!form.page1HeaderUrl && (
                      <div className="mb-6 border-b-2 border-slate-900 pb-3 text-xs text-slate-500">
                        Upload Page 1 Header to display letterhead
                      </div>
                    )}

                    <div className="mb-6 flex items-center justify-between text-xs text-slate-700">
                      <div>
                        <span className="font-semibold">Ref:</span> {form.refNo || "—"}
                      </div>
                      <div>
                        <span className="font-semibold">Date:</span> {formattedDate || "—"}
                      </div>
                    </div>

                    {(form.recipientEn || form.recipientAr) && (
                      <div className="mb-5 flex justify-between gap-4 text-sm">
                        <div>{form.recipientEn}</div>
                        <div dir="rtl">{form.recipientAr}</div>
                      </div>
                    )}

                    {(form.headingEn || form.headingAr) && (
                      <div className="mb-5 border-y border-slate-200 py-2.5 text-center">
                        {form.headingEn && (
                          <div className="text-base font-bold uppercase tracking-wide">
                            {form.headingEn}
                          </div>
                        )}
                        {form.headingAr && (
                          <div dir="rtl" className="text-base font-semibold">
                            {form.headingAr}
                          </div>
                        )}
                      </div>
                    )}

                    <div
                      className={`flex min-h-[340px] flex-col gap-5 text-sm leading-7 text-slate-800 ${
                        form.bodyDir === "rtl" ? "flex-col-reverse" : ""
                      }`}
                    >
                      <div
                        dir="ltr"
                        dangerouslySetInnerHTML={{
                          __html:
                            form.bodyHtml ||
                            "<p class='text-slate-400'>Letter body preview...</p>",
                        }}
                      />
                      {form.bodyHtmlAr && (
                        <div
                          dir="rtl"
                          className="border-t border-slate-200 pt-4"
                          dangerouslySetInnerHTML={{ __html: form.bodyHtmlAr }}
                        />
                      )}
                    </div>
                  </div>

                  <div className="mt-10 flex items-end justify-between border-t border-slate-200 pt-5">
                    <div className="w-52">
                      {form.signatureUrl && (
                        <img
                          src={form.signatureUrl}
                          alt="Signature"
                          className="mb-2 h-14 object-contain"
                        />
                      )}
                      <div className="border-t border-slate-800 pt-1 text-xs font-medium text-slate-700">
                        Authorized Signatory
                      </div>
                    </div>

                    {!form.noStamp && form.stampUrl && (
                      <img
                        src={form.stampUrl}
                        alt="Company Stamp"
                        className="h-24 w-24 object-contain opacity-90"
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

const UploadBox: React.FC<{
  label: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}> = ({ label, onChange }) => (
  <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-600 bg-[#06111d] px-3 py-4 text-center hover:border-amber-400">
    <span className="text-xs font-medium text-slate-200">{label}</span>
    <span className="mt-1 text-[11px] text-slate-400">PNG / JPG</span>
    <input
      type="file"
      accept="image/png,image/jpeg"
      onChange={onChange}
      className="hidden"
    />
  </label>
);

interface BlankLetterModalProps {
  open: boolean;
  onClose: () => void;
  defaultLogoUrl?: string;
}

const BlankLetterModal: React.FC<BlankLetterModalProps> = ({
  open,
  onClose,
  defaultLogoUrl,
}) => {
  if (!open) return null;
  return (
    <BlankLetterheadEditor
      onClose={onClose}
      defaultLogoUrl={defaultLogoUrl}
    />
  );
};

export default BlankLetterModal;