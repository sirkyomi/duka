import { useState } from "react";
import { Pencil, X } from "lucide-react";

type Color = { value: string; token?: string };
export type Box = {
  id: string;
  name: string;
  type: string;
  depth: number;
  coverage?: {
    x: number;
    y: number;
    width: number;
    height: number;
    bits: string;
  };
  hit?: { d: string; rule: CanvasFillRule };
  polygon?: [number, number][];
  x: number;
  y: number;
  width: number;
  height: number;
  style?: {
    editable?: boolean;
    content?: string;
    geometry?: Partial<
      Record<"x" | "y" | "width" | "height" | "rotation", number>
    >;
    opacity: number;
    rotation: number;
    radius?: number | number[];
    fills: { type: string; opacity: number; colors: Color[] }[];
    strokes: (Color & { width: number; opacity: number })[];
    font?: {
      family: string;
      size: number;
      weight: number | string;
      lineHeight: number;
      spacing: number;
    };
  };
};
const types: Record<string, string> = {
  text: "Text",
  frame: "Frame",
  rect: "Rechteck",
  group: "Gruppe",
  image: "Bild",
  ellipse: "Ellipse",
  line: "Linie",
  polygon: "Polygon",
  path: "Pfad",
};
const number = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
const px = (n: number) => number.format(n) + " px";
const percent = (n: number) => number.format(n * 100) + " %";
function Paint({ color }: { color: Color }) {
  return (
    <div className="paint">
      <span style={{ backgroundColor: color.value }} />
      {color.value}
      {color.token && <small>{color.token}</small>}
    </div>
  );
}
type Save = (changes: Record<string, string | number>) => Promise<void>;
function StyleForm({
  style: s,
  cancel,
  save,
  busy,
}: {
  style: NonNullable<Box["style"]>;
  cancel: () => void;
  save: Save;
  busy: boolean;
}) {
  const fields: [string, string, number, number, number, string][] = [
    ["opacity", "Deckkraft", s.opacity, 0, 100, "%"],
  ];
  const g = s.geometry;
  if (g) {
    if (g.x !== undefined)
      fields.push(["x", "X lokal", g.x, -100000, 100000, "px"]);
    if (g.y !== undefined)
      fields.push(["y", "Y lokal", g.y, -100000, 100000, "px"]);
    if (g.width !== undefined)
      fields.push(["width", "Breite", g.width, 1, 4096, "px"]);
    if (g.height !== undefined)
      fields.push(["height", "Höhe", g.height, 1, 4096, "px"]);
    if (g.rotation !== undefined)
      fields.push(["rotation", "Drehung", g.rotation, -360, 360, "°"]);
  }
  if (typeof s.radius === "number")
    fields.push(["cornerRadius", "Radius", s.radius, 0, 10000, "px"]);
  if (s.font)
    fields.push(
      ["fontSize", "Schriftgröße", s.font.size, 1, 1000, "px"],
      ["lineHeight", "Zeilenhöhe", s.font.lineHeight, 10, 1000, "%"],
      ["letterSpacing", "Laufweite", s.font.spacing, -100, 100, "px"],
    );
  const color =
    s.fills.length === 1 && s.fills[0].type === "solid"
      ? s.fills[0].colors[0]
      : undefined;
  const initial = color?.value ?? "";
  const [hex, setHex] = useState(initial);
  const [changes, setChanges] = useState<Record<string, number>>({});
  const different = hex.toLowerCase() !== initial.toLowerCase();
  const [content, setContent] = useState(s.content);
  const textChanged = content !== s.content;
  const textValid = !textChanged || Boolean(content?.trim());
  const hexValid = !different || /^#[0-9a-f]{6}$/i.test(hex);
  const valid = textValid && hexValid;
  const dirty = textChanged || different || Object.keys(changes).length > 0;
  return (
    <form
      className="style-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && dirty && valid)
          void save({
            ...changes,
            ...(different ? { color: hex } : {}),
            ...(textChanged && content !== undefined ? { content } : {}),
          });
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) cancel();
      }}
    >
      {content !== undefined && (
        <label className="copy-edit">
          Text
          <textarea
            value={content}
            maxLength={8192}
            rows={3}
            disabled={busy}
            onChange={(event) => setContent(event.target.value)}
            aria-invalid={!textValid}
          />
          {!textValid && (
            <small className="field-error" role="alert">
              Text darf nicht leer sein.
            </small>
          )}
        </label>
      )}
      {fields.map(([key, label, value, min, max, unit]) => {
        const factor = unit === "%" ? 100 : 1;
        const start = Number((value * factor).toFixed(5));
        return (
          <label key={key}>
            {label}
            <input
              type="number"
              step="any"
              min={Math.min(min, start)}
              max={Math.max(max, start)}
              required
              disabled={busy}
              defaultValue={start}
              onChange={(e) => {
                const n = e.currentTarget.valueAsNumber;
                const next = { ...changes };
                if (n === start) delete next[key];
                else next[key] = n / factor;
                setChanges(next);
              }}
            />
            <small>{unit}</small>
          </label>
        );
      })}
      {color && (
        <>
          <label className="color-edit-row">
            Füllung
            <input
              type="text"
              spellCheck={false}
              aria-invalid={!hexValid}
              value={hex}
              disabled={busy}
              onChange={(e) => setHex(e.target.value)}
            />
            <input
              type="color"
              className="color-picker-swatch"
              aria-label="Füllfarbe wählen"
              disabled={busy}
              value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : "#000000"}
              onChange={(e) => setHex(e.target.value)}
            />
          </label>
          {!hexValid ? (
            <small className="field-error" role="alert">
              Farbwert als #RRGGBB eingeben.
            </small>
          ) : (
            color.token && (
              <small>
                {different ? "Ersetzt nur hier " : "Verknüpft mit "}
                {color.token}
              </small>
            )
          )}
        </>
      )}
      <div>
        <button type="button" disabled={busy} onClick={cancel}>
          Abbrechen
        </button>
        <button type="submit" disabled={busy || !dirty || !valid}>
          Speichern
        </button>
      </div>
    </form>
  );
}
export function Inspector({
  box,
  save,
  busy,
  close,
  left,
}: {
  box: Box;
  save: Save;
  busy: boolean;
  close: () => void;
  left: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const s = box.style,
    f = s?.font;
  return (
    <section
      className={"popup inspector" + (left ? " left" : "")}
      aria-label="Eigenschaften"
    >
      <div className="inspector-title">
        <b title={box.name}>{box.name}</b>
        {s?.editable && !editing && (
          <button
            type="button"
            title="Eigenschaften bearbeiten"
            aria-label="Eigenschaften bearbeiten"
            disabled={busy}
            onClick={() => setEditing(true)}
          >
            <Pencil />
          </button>
        )}
        <button
          type="button"
          title="Eigenschaften ausblenden"
          aria-label="Eigenschaften ausblenden"
          onClick={close}
        >
          <X />
        </button>
      </div>
      <small>
        {types[box.type] ?? box.type} · #{box.id}
      </small>
      {editing && s?.editable ? (
        <StyleForm
          style={s}
          busy={busy}
          save={save}
          cancel={() => setEditing(false)}
        />
      ) : (
        <>
          <dl>
            <dt>Position</dt>
            <dd>
              {number.format(box.x)} / {number.format(box.y)}
            </dd>
            <dt>Größe</dt>
            <dd>
              {number.format(box.width)} × {px(box.height)}
            </dd>
            {s && (
              <>
                <dt>Deckkraft</dt>
                <dd>{percent(s.opacity)}</dd>
                {s.rotation !== 0 && (
                  <>
                    <dt>Drehung</dt>
                    <dd>{number.format(s.rotation)}°</dd>
                  </>
                )}
                {s.radius !== undefined && (
                  <>
                    <dt>Radius</dt>
                    <dd>
                      {Array.isArray(s.radius)
                        ? s.radius.map(px).join(" · ")
                        : px(s.radius)}
                    </dd>
                  </>
                )}
              </>
            )}
          </dl>
          {f && (
            <>
              <b>{f.family}</b>
              <dl>
                <dt>Schriftgröße</dt>
                <dd>{px(f.size)}</dd>
                <dt>Stärke</dt>
                <dd>{f.weight}</dd>
                <dt>Zeilenhöhe</dt>
                <dd>{percent(f.lineHeight)}</dd>
                <dt>Laufweite</dt>
                <dd>{px(f.spacing)}</dd>
              </dl>
            </>
          )}
          {s?.fills.map((fill, i) => (
            <div className="paint-group" key={i}>
              <b>
                {fill.type === "solid"
                  ? "Füllung"
                  : fill.type === "linear-gradient"
                    ? "Linearer Verlauf"
                    : "Radialer Verlauf"}
              </b>{" "}
              {fill.opacity !== 1 && percent(fill.opacity)}
              {fill.colors.map((c, j) => (
                <Paint key={j} color={c} />
              ))}
            </div>
          ))}
          {s?.strokes.map((line, i) => (
            <div className="paint-group" key={i}>
              <b>Kontur</b> {px(line.width)} · {percent(line.opacity)}
              <Paint color={line} />
            </div>
          ))}
        </>
      )}
    </section>
  );
}
