import { Icon } from "@/components/Icon";

export function HeroArt() {
  return (
    <div className="hero-art" aria-hidden="true">
      <div className="hero-art__bar">
        <span className="mono">BI3LYX / TOPOLOGY</span>
        <span className="hero-art__tag">Illustration</span>
      </div>

      <div className="hero-art__canvas">
        <svg
          className="hero-art__rings"
          viewBox="0 0 520 520"
          fill="none"
          focusable="false"
        >
          <defs>
            <radialGradient id="heroGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#087F68" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#087F68" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="heroHex" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0D4A41" />
              <stop offset="100%" stopColor="#082C29" />
            </linearGradient>
          </defs>
          <circle cx="260" cy="260" r="220" fill="url(#heroGlow)" />
          <circle cx="260" cy="260" r="208" stroke="#2F6B60" strokeDasharray="2 8" />
          <circle cx="260" cy="260" r="148" stroke="#2F6B60" strokeDasharray="2 8" />
          <circle cx="260" cy="260" r="90" stroke="#3D8577" strokeDasharray="2 6" />
          <path d="M260 112v58M260 350v58M112 260h58M350 260h58" stroke="#4E9B88" />
          <path
            d="M260 152 350 205v110l-90 53-90-53V205l90-53Z"
            fill="url(#heroHex)"
            stroke="#A5E6D4"
            strokeWidth="1.4"
          />
          <path
            d="M260 196 312 226v60l-52 30-52-30v-60l52-30Z"
            fill="#082C29"
            stroke="#087F68"
            strokeWidth="1.2"
          />
          <circle cx="260" cy="256" r="6" fill="#A5E6D4" />
          <circle cx="260" cy="112" r="4" fill="#C9A66B" />
          <circle cx="408" cy="260" r="4" fill="#A5E6D4" />
          <circle cx="260" cy="408" r="4" fill="#A5E6D4" />
          <circle cx="112" cy="260" r="4" fill="#A5E6D4" />
        </svg>

        <div className="hero-core">
          <span>BI3</span>
          <small>Native</small>
        </div>

        <span className="hero-node hero-node--network">
          <Icon name="network" size={15} />
          Réseau
        </span>
        <span className="hero-node hero-node--wallet">
          <Icon name="wallet" size={15} />
          Wallet
        </span>
        <span className="hero-node hero-node--explorer">
          <Icon name="compass" size={15} />
          Explorateur
        </span>
        <span className="hero-node hero-node--docs">
          <Icon name="book" size={15} />
          Documentation
        </span>
      </div>

      <div className="hero-art__footer">
        <span className="status-dot status-dot--pending" />
        Illustration conceptuelle · aucune donnée réseau affichée
      </div>
    </div>
  );
}
