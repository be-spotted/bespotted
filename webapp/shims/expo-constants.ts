const Constants = {
  expoConfig: {
    version: (import.meta.env.VITE_APP_VERSION as string | undefined) ?? "web",
    extra: {},
  },
};

export default Constants;
