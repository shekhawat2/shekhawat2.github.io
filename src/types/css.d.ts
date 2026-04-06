// Ambient module declarations for style and asset imports
// Keeps TypeScript/TS server from complaining about side-effect imports.
declare module '*.css';
declare module '*.module.css';
declare module '*.scss';
declare module '*.module.scss';
declare module '*.sass';
declare module '*.module.sass';
declare module '*.less';
declare module '*.module.less';
declare module '*.styl';
declare module '*.module.styl';
declare module '*.svg' {
  const src: string;
  export default src;
}
