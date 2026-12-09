"use client";

import { useEffect, useRef, useState } from "react";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import styles from "./confirmation-form.module.css";

type FieldId =
  | "salutation"
  | "employeeName"
  | "fatherName"
  | "rollNumber"
  | "linkNumber"
  | "meritNumber"
  | "dateOfBirth"
  | "appointmentOrder"
  | "appointmentOrderDate"
  | "allottedOffice"
  | "appointmentJoiningDate"
  | "appointmentJoiningPartOfDay"
  | "probationCompletionDate"
  | "probationCompletionPartOfDay"
  | "postingOrder"
  | "postingOrderDate"
  | "postingPlace"
  | "postingJoiningDate"
  | "ministerialQuota"
  | "institutionalTraining"
  | "departmentalExam"
  | "previousService"
  | "courtAppointment"
  | "pendingCourtCase"
  | "otherDetails"
  | "penaltyDuringProbation"
  | "probationIncrement"
  | "certificationDate"
  | "mobileNumber";

type FormValues = Record<FieldId, string>;
type LeaveRow = { from: string; to: string; days: string; reason: string; approvedBy: string; order: string; orderDate: string };
type FieldInput =
  | { id: FieldId; label: string; type: "date" | "text" }
  | { id: FieldId; label: string; type: "select"; options: { value: string; label: string }[] };
type FieldDefinition = {
  id: FieldId;
  label: string;
  className?: string;
  primaryInputLabel?: string;
  multiline?: boolean;
  compactField?: boolean;
  inputType?: "date" | "text";
  selectOptions?: { value: string; label: string }[];
  additionalInputs?: FieldInput[];
  answerIds?: FieldId[];
};

const PART_OF_DAY_OPTIONS = [
  { value: "मध्याह्न पूर्व", label: "मध्याह्न पूर्व" },
  { value: "मध्याह्न पश्चात", label: "मध्याह्न पश्चात" },
];
const SALUTATION_OPTIONS = ["श्री", "श्रीमती", "सुश्री"].map((value) => ({ value, label: value }));

const MIN_PDF_PIXEL_WIDTH = 1588;

const DATE_FIELD_IDS = new Set<FieldId>([
  "dateOfBirth",
  "appointmentOrderDate",
  "appointmentJoiningDate",
  "probationCompletionDate",
  "postingOrderDate",
  "postingJoiningDate",
  "departmentalExam",
  "certificationDate",
]);

const FIELD_SECTIONS: { title: string; fields: FieldDefinition[]; className?: string; compact?: boolean }[] = [
  {
    title: "कर्मचारी का विवरण",
    className: styles.employeeSection,
    fields: [
      { id: "salutation", label: "संबोधन", compactField: true, selectOptions: SALUTATION_OPTIONS },
      { id: "employeeName", label: "कार्मिक का नाम" },
      { id: "fatherName", label: "पिता का नाम" },
      { id: "rollNumber", label: "रोल नम्बर" },
      { id: "linkNumber", label: "लिंक नम्बर" },
      { id: "meritNumber", label: "मेरिट नम्बर" },
      { id: "dateOfBirth", label: "जन्म तिथि", inputType: "date" },
    ],
  },
  {
    title: "नियुक्ति एवं पदस्थापन",
    className: styles.appointmentSection,
    fields: [
      {
        id: "appointmentOrder",
        label: "कनि. लेखाकार पद हेतु जारी नियुक्ति आदेश क्रमांक व दिनांक (छायाप्रति संलग्न करें)",
        additionalInputs: [{ id: "appointmentOrderDate", label: "आदेश दिनांक", type: "date" }],
        answerIds: ["appointmentOrder", "appointmentOrderDate"],
      },
      { id: "allottedOffice", label: "नियुक्ति आदेश में आवंटित पदस्थापन कार्यालय", primaryInputLabel: "कार्यालय" },
      {
        id: "appointmentJoiningDate",
        label: "कनि. लेखाकार पद पर कार्यग्रहण तिथि (छायाप्रति संलग्न करें)",
        primaryInputLabel: "दिनांक",
        inputType: "date",
        additionalInputs: [{ id: "appointmentJoiningPartOfDay", label: "समय", type: "select", options: PART_OF_DAY_OPTIONS }],
        answerIds: ["appointmentJoiningDate", "appointmentJoiningPartOfDay"],
      },
      {
        id: "probationCompletionDate",
        label: "दो वर्ष की परिवीक्षाधीन प्रशिक्षणार्थी अवधि पूर्ण करने का दिनांक",
        primaryInputLabel: "दिनांक",
        inputType: "date",
        additionalInputs: [{ id: "probationCompletionPartOfDay", label: "समय", type: "select", options: PART_OF_DAY_OPTIONS }],
        answerIds: ["probationCompletionDate", "probationCompletionPartOfDay"],
      },
      {
        id: "postingOrder",
        className: styles.postingOrderField,
        label: "वर्तमान पदस्थापन आदेश क्रमांक व दिनांक, स्थान (छायाप्रति संलग्न करें)",
        additionalInputs: [
          { id: "postingOrderDate", label: "आदेश दिनांक", type: "date" },
          { id: "postingPlace", label: "स्थान", type: "text" },
        ],
        answerIds: ["postingOrder", "postingOrderDate", "postingPlace"],
      },
      { id: "postingJoiningDate", className: styles.postingJoiningField, label: "वर्तमान पदस्थापन कार्यग्रहण तिथि (छायाप्रति संलग्न करें)", primaryInputLabel: "दिनांक", inputType: "date" },
    ],
  },
  {
    title: "सेवा एवं परिवीक्षा संबंधी विवरण",
    className: styles.serviceSection,
    compact: true,
    fields: [
      { id: "ministerialQuota", label: "कनि. लेखाकार पद पर नियुक्ति यदि मंत्रालयिक कोटे (ME) में हुई है तो विवरण", multiline: true },
      { id: "institutionalTraining", label: "सांस्थानिक प्रशिक्षण प्राप्त करने की अवधि एवं स्थान (आदेश की छायाप्रति संलग्न करें)", multiline: true },
      { id: "departmentalExam", label: "विभागीय परीक्षा उत्तीर्ण करने की दिनांक (परीक्षा परिणाम की छायाप्रति संलग्न करें)", multiline: true, inputType: "date" },
      { id: "previousService", label: "ऐसे कनि. लेखाकार जिन्होंने पूर्व से राज्य सेवा में कार्यरत रहने पर पूर्व वेतन का विकल्प दिया है या नहीं?", multiline: true },
      { id: "courtAppointment", label: "यदि कनि. लेखाकार पद पर नियुक्ति माननीय न्यायालय के निर्णयानुसार की गई है, तो रिट याचिका एवं निर्णय का उल्लेख करें एवं छायाप्रति संलग्न करें।", multiline: true },
      { id: "pendingCourtCase", label: "यदि वर्तमान में कनि. लेखाकार नियुक्ति से संबंधित कोई रिट याचिका लम्बित है, तो उसका उल्लेख एवं वर्तमान स्थिति (यदि हां तो छायाप्रति संलग्न करें)", multiline: true },
      { id: "otherDetails", label: "अन्य कोई महत्वपूर्ण विवरण / लम्बित विभागीय जांच (छायाप्रति संलग्न करें)", multiline: true },
      { id: "penaltyDuringProbation", label: "परिवीक्षा अवधि में यदि कोई दण्डादेश जारी किया गया है तो उसका पूर्ण विवरण", multiline: true },
      { id: "probationIncrement", label: "क्या परिवीक्षाकाल में नियमानुसार अभिवृद्धि की जानी है। (विवरण, संबंधित दस्तावेज संलग्न करें)", multiline: true },
    ],
  },
];

const INITIAL_VALUES: FormValues = {
  salutation: "",
  employeeName: "",
  fatherName: "",
  rollNumber: "",
  linkNumber: "",
  meritNumber: "",
  dateOfBirth: "",
  appointmentOrder: "",
  appointmentOrderDate: "",
  allottedOffice: "",
  appointmentJoiningDate: "",
  appointmentJoiningPartOfDay: "",
  probationCompletionDate: "",
  probationCompletionPartOfDay: "",
  postingOrder: "",
  postingOrderDate: "",
  postingPlace: "",
  postingJoiningDate: "",
  ministerialQuota: "",
  institutionalTraining: "",
  departmentalExam: "",
  previousService: "",
  courtAppointment: "",
  pendingCourtCase: "",
  otherDetails: "",
  penaltyDuringProbation: "",
  probationIncrement: "",
  certificationDate: "",
  mobileNumber: "",
};

const EMPTY_LEAVE: LeaveRow = { from: "", to: "", days: "", reason: "", approvedBy: "", order: "", orderDate: "" };
function PageFrame({
  pageRef,
  children,
}: {
  pageRef: (element: HTMLDivElement | null) => void;
  children: React.ReactNode;
}) {
  return <div ref={pageRef} className={styles.page}>{children}</div>;
}

function Filled({ children }: { children?: string }) {
  return <span className={styles.filled}>{children || "\u00a0"}</span>;
}

function AutoGrowTextarea({
  value,
  onChange,
  compact = false,
}: {
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const manualHeightRef = useRef<number | null>(null);
  const pointerStartHeightRef = useRef<number | null>(null);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const resizeTextarea = () => {
      textarea.style.height = "auto";
      const computed = window.getComputedStyle(textarea);
      const lineHeight = Number.parseFloat(computed.lineHeight) || Number.parseFloat(computed.fontSize) * 1.2;
      const padding = Number.parseFloat(computed.paddingTop) + Number.parseFloat(computed.paddingBottom);
      const borders = Number.parseFloat(computed.borderTopWidth) + Number.parseFloat(computed.borderBottomWidth);
      const oneLineHeight = Math.max(Number.parseFloat(computed.minHeight) || 0, lineHeight + padding + borders);
      const contentNeedsSecondLine = textarea.scrollHeight > textarea.clientHeight;
      const contentHeight = compact
        ? (contentNeedsSecondLine ? lineHeight * 2 + padding + borders + 1 : oneLineHeight)
        : textarea.scrollHeight + borders;
      textarea.style.height = `${Math.max(contentHeight, manualHeightRef.current ?? 0)}px`;
    };

    resizeTextarea();
    window.addEventListener("resize", resizeTextarea);
    return () => window.removeEventListener("resize", resizeTextarea);
  }, [compact, value]);

  return (
    <textarea
      ref={textareaRef}
      className={compact ? styles.compactTextarea : undefined}
      rows={compact ? 1 : 2}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onPointerDown={() => {
        pointerStartHeightRef.current = textareaRef.current?.getBoundingClientRect().height ?? null;
      }}
      onPointerUp={() => {
        const height = textareaRef.current?.getBoundingClientRect().height;
        if (height && pointerStartHeightRef.current && Math.abs(height - pointerStartHeightRef.current) > 1) {
          manualHeightRef.current = height;
        }
        pointerStartHeightRef.current = null;
      }}
    />
  );
}

function ParticularsPage({
  pageRef,
  values,
  leaves,
}: {
  pageRef: (element: HTMLDivElement | null) => void;
  values: FormValues;
  leaves: LeaveRow[];
}) {
  const allFields = FIELD_SECTIONS.flatMap((section) => section.fields);
  const totalLeaveDays = leaves.reduce((sum, row) => sum + (Number.parseInt(row.days, 10) || 0), 0);
  const contentRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const contentKey = JSON.stringify({ values, leaves });

  useEffect(() => {
    const content = contentRef.current;
    const page = content?.parentElement;
    if (!content || !page) return;

    const updateScale = () => {
      const pageStyle = window.getComputedStyle(page);
      const availableHeight = page.clientHeight - Number.parseFloat(pageStyle.paddingTop) - Number.parseFloat(pageStyle.paddingBottom);
      const nextScale = Math.min(1, availableHeight / content.scrollHeight);
      setScale((current) => Math.abs(current - nextScale) < 0.002 ? current : nextScale);
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(page);
    observer.observe(content);
    return () => observer.disconnect();
  }, [contentKey]);

  return (
    <PageFrame pageRef={pageRef}>
      <div
        ref={contentRef}
        className={styles.particularsContent}
        style={{ transform: `scale(${scale})` }}
      >
        <h2 className={styles.pageTitle}>
          कनिष्ठ लेखाकार पद पर दो वर्ष की परिवीक्षाधीन प्रशिक्षणार्थी अवधि पूर्ण करने पर स्थायीकरण एवं<br />
          नियमित वेतनमान स्वीकृति बाबत वांछित सूचना:-
        </h2>
        <table className={styles.particularsTable}>
          <colgroup><col className={styles.numberColumn} /><col /><col className={styles.valueColumn} /></colgroup>
          <tbody>
            {allFields.map((field, index) => (
              <tr key={field.id}>
                <td className={styles.numberCell}>{index + 1}.</td>
                <td>{field.label}</td>
                <td className={styles.answerCell}>
                  {(field.answerIds ?? [field.id])
                    .map((id) => DATE_FIELD_IDS.has(id) ? formatDateForPdf(values[id]) : values[id])
                    .filter(Boolean)
                    .join(" , ")}
                </td>
              </tr>
            ))}
            <tr>
              <td className={styles.numberCell}>22.</td>
              <td colSpan={2}>परिवीक्षा अवधि में लिए गए असाधारण अवकाश का विवरण:-</td>
            </tr>
          </tbody>
        </table>
        <table className={styles.leaveTable}>
          <colgroup>
            <col className={styles.numberColumn} />
            <col />
            <col />
            <col />
            <col />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2}>क्र.सं.</th>
              <th colSpan={2}>असाधारण अवकाश का विवरण</th>
              <th rowSpan={2}>कुल दिवस</th>
              <th rowSpan={2}>असाधारण अवकाश का कारण</th>
              <th rowSpan={2}>अवकाश स्वीकृतकर्ता</th>
              <th rowSpan={2}>अवकाश स्वीकृति आदेश क्रमांक / दिनांक (छायाप्रति संलग्न करें)</th>
            </tr>
            <tr><th>कब से</th><th>कब तक</th></tr>
            <tr className={styles.columnNumberRow}>
              <th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th><th>7</th>
            </tr>
          </thead>
          <tbody>
            {leaves.map((row, index) => (
              <tr key={index}>
                <td>{index + 1}</td>
                <td>{formatDateForPdf(row.from)}</td>
                <td>{formatDateForPdf(row.to)}</td>
                <td>{row.days}</td>
                <td>{row.reason}</td><td>{row.approvedBy}</td>
                <td>{[row.order, formatDateForPdf(row.orderDate)].filter(Boolean).join(" , ")}</td>
              </tr>
            ))}
            <tr className={styles.totalRow}><td colSpan={3}>कुल</td><td>{totalLeaveDays || ""}</td><td colSpan={3}></td></tr>
          </tbody>
        </table>
        <p className={styles.tableFootnote}>* कॉलम सं. 06 में अवकाश स्वीकृतकर्ता अधिकारी से अभिप्राय नियुक्ति अधिकारी (निदेशक कोष एवं लेखा विभाग) से है।</p>
      </div>
    </PageFrame>
  );
}

function CertificationPage({
  pageRef,
  values,
  leaveDays,
}: {
  pageRef: (element: HTMLDivElement | null) => void;
  values: FormValues;
  leaveDays: number;
}) {
  return (
    <PageFrame pageRef={pageRef}>
      <p className={styles.declaration}>
        उपरोक्त तथ्य एवं सूचनाएं सही हैं एवं मेरे द्वारा किसी तथ्य को छुपाया नहीं गया है। उक्त में से कोई सूचना गलत पाये जाने पर मैं व्यक्तिगत रूप से जिम्मेदार रहूँगा/रहूँगी।
      </p>
      <div className={styles.dateAndEmployeeSign}>
        <span>दिनांक:- <Filled>{formatDateForPdf(values.certificationDate)}</Filled></span>
        <span className={styles.alignRight}>{[values.salutation, values.employeeName.trim() || "हस्ताक्षर कार्मिक"].filter(Boolean).join(" ")}<br />मोबाइल नम्बर <Filled>{values.mobileNumber}</Filled></span>
      </div>
      <p className={styles.certificateText}>
        प्रमाणित किया जाता है कि <Filled>{values.salutation}</Filled> <Filled>{values.employeeName}</Filled> कनिष्ठ लेखाकार के पद पर दिनांक <Filled>{[formatDateForPdf(values.appointmentJoiningDate), values.appointmentJoiningPartOfDay].filter(Boolean).join(" , ")}</Filled> से कार्यरत हैं। उपरोक्त विवरण का सत्यापन कार्मिक के सेवा रिकॉर्ड से कर लिया गया है जिसके अनुसार उक्त विवरण पूर्णतया सही है। <Filled>{values.salutation}</Filled> <Filled>{values.employeeName}</Filled> द्वारा परिवीक्षा अवधि में कुल <Filled>{String(leaveDays)}</Filled> दिवस का असाधारण अवकाश लिया गया है तथा असाधारण अवकाश का अन्य कोई प्रकरण लम्बित नहीं है।
      </p>
      <p className={styles.certificateText}>
        <Filled>{values.salutation}</Filled> <Filled>{values.employeeName}</Filled> कनिष्ठ लेखाकार द्वारा परिवीक्षा प्रशिक्षण अवधि में की गई सेवाएं एवं कार्य व्यवहार संतोषजनक हैं एवं इनके विरुद्ध कोई विभागीय जांच लम्बित एवं अनुशासनात्मक कार्यवाही प्रस्तावित नहीं है एवं इस अवधि में इनके विरुद्ध कोई दण्डादेश जारी नहीं किया गया है। अतः परिवीक्षा प्रशिक्षण काल सफलता पूर्वक पूर्ण करने पर इन्हें नियमित वेतनमान स्वीकृति / स्थायीकरण करने की अभिशंसा की जाती है।
      </p>
      <div className={`${styles.dateAndEmployeeSign} ${styles.officeSignature}`}>
        <span></span>
        <span className={styles.alignRight}>हस्ताक्षर कार्यालयाध्यक्ष<br />मय पदनाम एवं मोहर</span>
      </div>
    </PageFrame>
  );
}

function displayError(error: unknown) {
  return error instanceof Error ? error.message : "अज्ञात त्रुटि";
}

function formatDateForPdf(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function getProbationCompletion(joiningDate: string, joiningPartOfDay: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(joiningDate);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const completionYear = year + 2;
  const lastDayOfMonth = new Date(Date.UTC(completionYear, month, 0)).getUTCDate();
  const completion = new Date(Date.UTC(completionYear, month - 1, Math.min(day, lastDayOfMonth)));

  if (joiningPartOfDay === "मध्याह्न पूर्व") {
    completion.setUTCDate(completion.getUTCDate() - 1);
  } else if (joiningPartOfDay !== "मध्याह्न पश्चात") {
    return null;
  }

  const completionDate = [completion.getUTCFullYear(), completion.getUTCMonth() + 1, completion.getUTCDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

  return {
    date: completionDate,
    partOfDay: joiningPartOfDay === "मध्याह्न पूर्व" ? "मध्याह्न पश्चात" : "मध्याह्न पूर्व",
  };
}

export default function ConfirmationFormClient() {
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [leaves, setLeaves] = useState<LeaveRow[]>([{ ...EMPTY_LEAVE }]);
  const [mobileNumber, setMobileNumber] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState("");
  const [exportError, setExportError] = useState(false);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const totalLeaveDays = leaves.reduce((sum, row) => sum + (Number.parseInt(row.days, 10) || 0), 0);
  const formValues = { ...values, mobileNumber };

  const updateValue = (id: FieldId, value: string) => {
    setValues((current) => {
      const next = { ...current, [id]: value };
      if (id === "appointmentJoiningDate" || id === "appointmentJoiningPartOfDay") {
        const completion = getProbationCompletion(next.appointmentJoiningDate, next.appointmentJoiningPartOfDay);
        next.probationCompletionDate = completion?.date ?? "";
        next.probationCompletionPartOfDay = completion?.partOfDay ?? "";
      }
      return next;
    });
  };
  const updateLeave = (rowIndex: number, field: keyof LeaveRow, value: string) => {
    setLeaves((current) => current.map((row, index) => index === rowIndex ? { ...row, [field]: value } : row));
  };
  const addLeave = () => {
    setLeaves((current) => [...current, { ...EMPTY_LEAVE }]);
  };
  const removeLeave = (rowIndex: number) => {
    setLeaves((current) => current.filter((_, index) => index !== rowIndex));
  };

  const downloadPdf = async () => {
    setIsExporting(true);
    setExportMessage("");
    setExportError(false);
    try {
      const font = new FontFace("DVOT-Yogesh", "url('/fonts/DVOTYOGESH_N_SHIP.TTF') format('truetype')");
      await font.load();
      document.fonts.add(font);
      await document.fonts.ready;

      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
      for (let index = 0; index < pageRefs.current.length; index += 1) {
        const page = pageRefs.current[index];
        if (!page) throw new Error(`प्रपत्र का पृष्ठ ${index + 1} उपलब्ध नहीं है।`);
        const bounds = page.getBoundingClientRect();
        const scrollX = window.scrollX;
        const scrollY = window.scrollY;
        const scale = Math.max(2, MIN_PDF_PIXEL_WIDTH / page.clientWidth);
        const canvas = await html2canvas(page, {
          backgroundColor: "#ffffff",
          scale,
          x: -(bounds.left + scrollX),
          y: -(bounds.top + scrollY),
          scrollX,
          scrollY,
          useCORS: true,
          foreignObjectRendering: true,
          onclone: async (clonedDocument) => {
            await clonedDocument.fonts.load('13px "DVOT-Yogesh"');
            await clonedDocument.fonts.ready;
          },
        });
        const sample = document.createElement("canvas");
        sample.width = 64;
        sample.height = 64;
        const sampleContext = sample.getContext("2d");
        if (!sampleContext) throw new Error("PDF पृष्ठ की जाँच नहीं हो सकी।");
        sampleContext.drawImage(canvas, 0, 0, sample.width, sample.height);
        const pixels = sampleContext.getImageData(0, 0, sample.width, sample.height).data;
        let hasContent = false;
        for (let pixel = 0; pixel < pixels.length; pixel += 4) {
          if (pixels[pixel] < 245 || pixels[pixel + 1] < 245 || pixels[pixel + 2] < 245) {
            hasContent = true;
            break;
          }
        }
        if (!hasContent) throw new Error(`PDF पृष्ठ ${index + 1} खाली मिला।`);
        if (index > 0) pdf.addPage("a4", "portrait");
        pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, 210, 297, undefined, "FAST");
      }
      pdf.save("junior-accountant-confirmation-form.pdf");
      setExportMessage("PDF डाउनलोड हो गया।");
    } catch (error) {
      setExportError(true);
      setExportMessage(`PDF डाउनलोड नहीं हो सका: ${displayError(error)}`);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <main className={styles.container}>
      <header className={styles.intro}>
        <h1>कनिष्ठ लेखाकार स्थायीकरण एवं नियमित वेतनमान प्रपत्र</h1>
        <p>नीचे विवरण भरें, फिर दो पृष्ठों का साफ A4 PDF डाउनलोड करें। PDF में DVOT Yogesh फ़ॉन्ट का उपयोग होगा।</p>
      </header>

      <section className={styles.editor} aria-label="प्रपत्र विवरण भरें">
        {FIELD_SECTIONS.map((section) => (
          <fieldset className={`${styles.fieldset} ${section.className ?? ""}`} key={section.title}>
            <legend>{section.title}</legend>
            <div className={styles.inputGrid}>
              {section.fields.map((field) => (
                field.additionalInputs || field.primaryInputLabel ? (
                  <div className={`${styles.compositeField} ${field.multiline ? styles.wideField : ""} ${field.className ?? ""}`} key={field.id}>
                    <span>{field.label}</span>
                    <div className={styles.fieldControls}>
                      {[
                        {
                          id: field.id,
                          label: field.primaryInputLabel ?? "आदेश क्रमांक",
                          type: field.inputType ?? "text",
                        },
                        ...(field.additionalInputs ?? []),
                      ].map((input) => (
                        <label key={input.id}>
                          <span>{input.label}</span>
                          {input.type === "select" ? (
                            <select value={values[input.id]} onChange={(event) => updateValue(input.id, event.target.value)}>
                              <option value="">चुनें</option>
                              {input.options.map((option) => (
                                <option key={option.value} value={option.value}>{option.label}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type={input.type}
                              value={values[input.id]}
                              onChange={(event) => updateValue(input.id, event.target.value)}
                            />
                          )}
                        </label>
                      ))}
                    </div>
                  </div>
                ) : (
                  <label className={`${field.multiline ? styles.wideField : ""} ${field.compactField ? styles.compactField : ""}`} key={field.id}>
                    <span>{field.label}</span>
                    {field.selectOptions ? (
                      <select value={values[field.id]} onChange={(event) => updateValue(field.id, event.target.value)}>
                        <option value="">चुनें</option>
                        {field.selectOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    ) : field.multiline && !field.inputType ? (
                      <AutoGrowTextarea
                        value={values[field.id]}
                        onChange={(value) => updateValue(field.id, value)}
                        compact={section.compact}
                      />
                    ) : (
                      <input
                        type={field.inputType ?? "text"}
                        value={values[field.id]}
                        onChange={(event) => updateValue(field.id, event.target.value)}
                      />
                    )}
                  </label>
                )
              ))}
            </div>
          </fieldset>
        ))}

        <fieldset className={styles.fieldset}>
          <legend>22. परिवीक्षा अवधि में लिया गया असाधारण अवकाश</legend>
          <p className={styles.leaveHelp}>आवश्यकतानुसार अवकाश की प्रविष्टियां जोड़ें।</p>
          <div className={styles.leaveEditor}>
            {leaves.map((row, index) => (
              <div className={styles.leaveEditorRow} key={index}>
                <div className={styles.leaveRowHeading}>
                  <strong>अवकाश {index + 1}</strong>
                  <button
                    className={styles.removeLeaveButton}
                    type="button"
                    aria-label={`अवकाश ${index + 1} हटाएँ`}
                    onClick={() => removeLeave(index)}
                  >
                    हटाएँ
                  </button>
                </div>
                <label>कब से<input type="date" value={row.from} onChange={(event) => updateLeave(index, "from", event.target.value)} /></label>
                <label>कब तक<input type="date" value={row.to} onChange={(event) => updateLeave(index, "to", event.target.value)} /></label>
                <label className={styles.leaveDaysField}>कुल दिवस<input value={row.days} onChange={(event) => updateLeave(index, "days", event.target.value)} /></label>
                <label className={styles.leaveReasonField}>अवकाश का कारण<input value={row.reason} onChange={(event) => updateLeave(index, "reason", event.target.value)} /></label>
                <label className={styles.leaveApproverField}>स्वीकृतकर्ता<input value={row.approvedBy} onChange={(event) => updateLeave(index, "approvedBy", event.target.value)} /></label>
                <div className={styles.leaveOrderField}>
                  <label>आदेश क्रमांक<input value={row.order} onChange={(event) => updateLeave(index, "order", event.target.value)} /></label>
                  <label>आदेश दिनांक<input type="date" value={row.orderDate} onChange={(event) => updateLeave(index, "orderDate", event.target.value)} /></label>
                </div>
              </div>
            ))}
          </div>
          <button className={styles.addLeaveButton} type="button" onClick={addLeave}>+ अवकाश विवरण जोड़ें</button>
          <p className={styles.leaveTotal}>कुल असाधारण अवकाश दिवस: {totalLeaveDays}</p>
        </fieldset>
        <fieldset className={styles.fieldset}>
          <legend>प्रमाणन पृष्ठ के लिए अतिरिक्त विवरण</legend>
          <div className={styles.inputGrid}>
            <label className={styles.mobileInput}>दिनांक<input type="date" value={values.certificationDate} onChange={(event) => updateValue("certificationDate", event.target.value)} /></label>
            <label className={styles.mobileInput}>कार्मिक का मोबाइल नम्बर<input value={mobileNumber} onChange={(event) => setMobileNumber(event.target.value)} /></label>
          </div>
        </fieldset>
        <div className={styles.actions}>
          <button type="button" onClick={downloadPdf} disabled={isExporting}>
            {isExporting ? "PDF तैयार हो रहा है…" : "A4 PDF डाउनलोड करें"}
          </button>
          {exportMessage && <p className={exportError ? styles.error : styles.success} role={exportError ? "alert" : "status"}>{exportMessage}</p>}
        </div>
      </section>

      <section className={styles.preview} aria-label="प्रपत्र का पूर्वावलोकन">
        <h2>पूर्वावलोकन</h2>
        <ParticularsPage pageRef={(element) => { pageRefs.current[0] = element; }} values={formValues} leaves={leaves} />
        <CertificationPage pageRef={(element) => { pageRefs.current[1] = element; }} values={formValues} leaveDays={totalLeaveDays} />
      </section>
    </main>
  );
}
