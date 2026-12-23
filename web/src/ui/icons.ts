// Icons come from lucide only, imported one by one so the bundle keeps just these.
import {
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleX,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  FileText,
  Info,
  KeyRound,
  Link,
  Moon,
  Play,
  Plus,
  RotateCw,
  ShieldCheck,
  Sun,
  Trash2,
  TriangleAlert,
  Upload,
  X,
  createElement,
  type IconNode,
} from "lucide";

const ICONS = {
  check: Check,
  alert: CircleAlert,
  ok: CircleCheck,
  mixed: CircleMinus,
  disagree: CircleX,
  notCompared: CircleDashed,
  download: Download,
  eye: Eye,
  eyeOff: EyeOff,
  example: FlaskConical,
  file: FileText,
  info: Info,
  key: KeyRound,
  link: Link,
  moon: Moon,
  play: Play,
  plus: Plus,
  retry: RotateCw,
  shield: ShieldCheck,
  sun: Sun,
  trash: Trash2,
  warn: TriangleAlert,
  upload: Upload,
  close: X,
} satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICONS;

/** A decorative 18px icon. The button or text next to it carries the name. */
export function icon(name: IconName): SVGElement {
  const el = createElement(ICONS[name], { width: 18, height: 18, "aria-hidden": "true", focusable: "false" });
  el.setAttribute("class", "icon");
  return el as unknown as SVGElement;
}
