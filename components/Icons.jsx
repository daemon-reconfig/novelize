const P = ({ d, ...p }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {d}
  </svg>
);
export const IChevDown = () => <P d={<path d="m6 9 6 6 6-6" />} />;
export const IChevL = () => <P d={<path d="m15 18-6-6 6-6" />} />;
export const IChevR = () => <P d={<path d="m9 18 6-6-6-6" />} />;
export const IList = () => <P d={<><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></>} />;
export const IBook = () => <P d={<><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" /><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" /></>} />;
export const IType = () => <P d={<><path d="M4 7V5h11v2M9.5 5v14M7 19h5" /><path d="M14 12v-1h7v1M17.5 11v8M16 19h3" /></>} />;
export const IGlobe = () => <P d={<><circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20" /></>} />;
export const IMore = () => <P d={<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>} />;
export const IEdit = () => <P d={<><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></>} />;
export const IHome = () => <P d={<><path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M9 22V12h6v10" /></>} />;
export const IBack = () => <P d={<path d="M19 12H5M12 19l-7-7 7-7" />} />;
export const IUpload = () => <P d={<><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m17 8-5-5-5 5M12 3v12" /></>} />;
export const ITrash = () => <P d={<><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></>} />;
export const IShare = () => <P d={<><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" /></>} />;
export const IUsers = () => <P d={<><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></>} />;
export const IDownload = () => <P d={<><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5M12 15V3" /></>} />;
export const IPlay = () => <P d={<path d="m6 4 14 8-14 8z" />} />;
export const IPause = () => <P d={<path d="M7 4h3v16H7zM14 4h3v16h-3z" />} />;
export const IStop = () => <P d={<rect x="5" y="5" width="14" height="14" rx="2" />} />;
export const IX = () => <P d={<path d="M18 6 6 18M6 6l12 12" />} />;
export const IPlus = () => <P d={<path d="M12 5v14M5 12h14" />} />;
export const ISpeaker = () => <P d={<><path d="M11 5 6 9H2v6h4l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></>} />;
export const ISearch = () => <P d={<><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></>} />;
export const IMax = () => <P d={<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />} />;
export const IDots = () => <P d={<><circle cx="5" cy="12" r="1.4" fill="currentColor" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /><circle cx="19" cy="12" r="1.4" fill="currentColor" /></>} />;
export const ILogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="2" y="10" width="3" height="10" rx="1.5" fill="currentColor" opacity=".55" />
    <rect x="7" y="5" width="3" height="15" rx="1.5" fill="currentColor" opacity=".55" />
    <rect x="12" y="8" width="3" height="12" rx="1.5" fill="var(--lamp)" />
    <rect x="17" y="3" width="3" height="17" rx="1.5" fill="currentColor" opacity=".25" />
  </svg>
);
export const ILink = () => <P d={<><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></>} />;
export const ICloud = () => <P d={<path d="M17.5 19H8a6 6 0 1 1 5.7-7.9A4.5 4.5 0 1 1 17.5 19z" />} />;
export const IRefresh = () => <P d={<><path d="M21 12a9 9 0 1 1-2.6-6.4L21 8" /><path d="M21 3v5h-5" /></>} />;
export const ISpark = () => <P d={<><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /><path d="m6 6 2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></>} />;
export const ISend = () => <P d={<path d="m22 2-7 20-4-9-9-4z" />} />;
