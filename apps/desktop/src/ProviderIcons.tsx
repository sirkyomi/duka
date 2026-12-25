import { useId } from "react";

export const providers = ["Codex", "OpenCode", "Claude Code", "Google"] as const;
export type Provider = (typeof providers)[number];

export type Model = {
  preferred?: boolean;
  id: string;
  name: string;
  efforts: string[];
  standard: string;
};

export const providerMeta: Record<
  Provider,
  {
    label: string;
    subheading: string;
    description: string;
    cliName: string;
    installCommand?: string;
    supportsLogin: boolean;
  }
> = {
  Codex: {
    label: "Codex",
    subheading: "OpenAI",
    description: "OpenAI-Modelle über ChatGPT-Abo oder API-Schlüssel",
    cliName: "codex",
    installCommand: "npm i -g @openai/codex",
    supportsLogin: true,
  },
  "Claude Code": {
    label: "Claude Code",
    subheading: "Anthropic",
    description: "Claude Sonnet & Opus über lokales Claude-Abo oder API-Schlüssel",
    cliName: "claude",
    installCommand: "npm i -g @anthropic-ai/claude-code",
    supportsLogin: true,
  },
  Google: {
    label: "Google",
    subheading: "Google",
    description: "Gemini-Modelle über lokale Antigravity-CLI oder Gemini-Schlüssel",
    cliName: "agy",
    supportsLogin: true,
  },
  OpenCode: {
    label: "OpenCode",
    subheading: "OpenCode",
    description: "Lokale & freie Modelle über OpenCode-CLI",
    cliName: "opencode",
    installCommand: "npm i -g opencode-ai",
    supportsLogin: false,
  },
};

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg
      className={`model-icon${className ? ` ${className}` : ""}`}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.23 0 12 0 7.31 0 3.25 2.69 1.28 6.61l3.99 3.1c.94-2.79 3.59-4.96 6.73-4.96z"
      />
      <path
        fill="#4285F4"
        d="M23.49 12.28c0-.8-.07-1.57-.2-2.28H12v4.51h6.47c-.29 1.48-1.14 2.73-2.39 3.59l3.87 3c2.25-2.07 3.54-5.12 3.54-8.82z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.3a7.12 7.12 0 0 1-.39-2.3c0-.8.14-1.57.39-2.3L1.28 6.61A11.91 11.91 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l3.99-3.09z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.07.72-2.46 1.15-4.07 1.15-3.14 0-5.79-2.17-6.73-4.96L1.28 17.39C3.25 21.31 7.31 24 12 24z"
      />
    </svg>
  );
}

function GeminiIcon({ className }: { className?: string }) {
  const id = useId();
  const gradId = `gemini-grad-${id.replace(/:/g, "")}`;
  return (
    <svg
      className={`model-icon${className ? ` ${className}` : ""}`}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="2"
          y1="2"
          x2="22"
          y2="22"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="50%" stopColor="#9B72CB" />
          <stop offset="100%" stopColor="#D96570" />
        </linearGradient>
      </defs>
      <path
        d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81"
        fill={`url(#${gradId})`}
      />
    </svg>
  );
}

function ClaudeIcon({ className }: { className?: string }) {
  return (
    <svg
      className={`model-icon${className ? ` ${className}` : ""}`}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="m4.714 15.956 4.718-2.648.079-.23-.08-.128h-.23l-.79-.048-2.695-.073-2.337-.097-2.265-.122-.57-.121-.535-.704.055-.353.48-.321.685.06 1.518.104 2.277.157 1.651.098 2.447.255h.389l.054-.158-.133-.097-.103-.098-2.356-1.596-2.55-1.688-1.336-.972-.722-.491L2 6.223l-.158-1.008.656-.722.88.06.224.061.893.686 1.906 1.476 2.49 1.833.364.304.146-.104.018-.072-.164-.274-1.354-2.446-1.445-2.49-.644-1.032-.17-.619a3 3 0 0 1-.103-.729L6.287.133L6.7 0l.995.134.42.364.619 1.415L9.735 4.14l1.555 3.03.455.898.243.832.09.255h.159V9.01l.127-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.583.28.48.685-.067.444-.286 1.851-.558 2.903-.365 1.942h.213l.243-.242.983-1.306 1.652-2.064.728-.82.85-.904.547-.431h1.032l.759 1.129-.34 1.166-1.063 1.347-.88 1.142-1.263 1.7-.79 1.36.074.11.188-.02 2.853-.606 1.542-.28 1.84-.315.832.388.09.395-.327.807-1.967.486-2.307.462-3.436.813-.043.03.049.061 1.548.146.662.036h1.62l3.018.225.79.522.473.638-.08.485-1.213.62-1.64-.389-3.825-.91-1.31-.329h-.183v.11l1.093 1.068 2.003 1.81 2.508 2.33.127.578-.321.455-.34-.049-2.204-1.657-.85-.747-1.925-1.62h-.127v.17l.443.649 2.343 3.521.122 1.08-.17.353-.607.213-.668-.122-1.372-1.924-1.415-2.168-1.141-1.943-.14.08-.674 7.254-.316.37-.728.28-.607-.461-.322-.747.322-1.476.388-1.924.316-1.53.285-1.9.17-.632-.012-.042-.14.018-1.432 1.967-2.18 2.945-1.724 1.845-.413.164-.716-.37.066-.662.401-.589 2.386-3.036 1.439-1.882.929-1.086-.006-.158h-.055L4.138 18.56l-1.13.146-.485-.456.06-.746.231-.243 1.907-1.312Z"
        fill="#D97757"
      />
    </svg>
  );
}

function OpenAIIcon({ className }: { className?: string }) {
  return (
    <svg
      className={`model-icon${className ? ` ${className}` : ""}`}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654 2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"
        fill="#212421"
      />
    </svg>
  );
}

function OpenCodeIcon({ className }: { className?: string }) {
  return (
    <svg
      className={`model-icon${className ? ` ${className}` : ""}`}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      aria-hidden="true"
    >
      <path d="M4 1h16v22H4V1Z" fill="#211E1E" />
      <path d="M8 5h8v14H8V5Z" fill="#FFFFFF" />
      <path d="M8 10h8v9H8v-9Z" fill="#CFCECD" />
    </svg>
  );
}

export function ProviderIcon({
  provider,
  className,
}: {
  provider: Provider;
  className?: string;
}) {
  switch (provider) {
    case "Google":
      return <GoogleIcon className={className} />;
    case "Claude Code":
      return <ClaudeIcon className={className} />;
    case "Codex":
      return <OpenAIIcon className={className} />;
    case "OpenCode":
      return <OpenCodeIcon className={className} />;
  }
}

export function ModelIcon({
  provider,
  modelId,
  modelName,
  className,
}: {
  provider: Provider;
  modelId?: string;
  modelName?: string;
  className?: string;
}) {
  if (provider === "Google") {
    return <GeminiIcon className={className} />;
  }
  if (provider === "OpenCode") {
    const label = `${modelId ?? ""} ${modelName ?? ""}`.toLowerCase();
    if (label.includes("gemini")) return <GeminiIcon className={className} />;
    if (label.includes("claude")) return <ClaudeIcon className={className} />;
    if (
      label.includes("gpt") ||
      label.includes("codex") ||
      /\bo[134]\b/.test(label)
    ) {
      return <OpenAIIcon className={className} />;
    }
    return <OpenCodeIcon className={className} />;
  }
  return <ProviderIcon provider={provider} className={className} />;
}

export function resolveProvider(name?: string): Provider {
  if (name === "Google" || name === "Claude Code" || name === "OpenCode") {
    return name;
  }
  return "Codex";
}
