// pdfmake 0.3 ships no types; only the server API AgenticSOC uses is declared.
declare module 'pdfmake' {
  interface IPdfOutput {
    getBuffer(): Promise<Buffer>;
  }
  interface IPdfMake {
    setFonts(fonts: Record<string, Record<string, string>>): void;
    setUrlAccessPolicy(policy: (url: string) => boolean): void;
    setLocalAccessPolicy(policy: (file: string) => boolean): void;
    createPdf(definition: Record<string, unknown>): IPdfOutput;
  }
  const pdfmake: IPdfMake;
  export default pdfmake;
}

// Browser build, used by the SOC Metrics PDF export.
declare module 'pdfmake/build/pdfmake' {
  interface IPdfBrowserOutput {
    download(fileName?: string): Promise<void>;
  }
  interface IPdfMakeBrowser {
    addVirtualFileSystem(vfs: Record<string, string>): void;
    createPdf(definition: Record<string, unknown>): IPdfBrowserOutput;
  }
  const pdfMake: IPdfMakeBrowser;
  export default pdfMake;
}
declare module 'pdfmake/build/vfs_fonts' {
  const vfs: Record<string, string>;
  export default vfs;
}
