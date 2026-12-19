export {};

declare module "@opencode/plugin" {
  const plugin: {
    defineWindow(setup: (ctx: WindowContext) => void): PluginHalf;
  };
  export default plugin;
}
