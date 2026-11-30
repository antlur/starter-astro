interface FormsEnvironment {
  DEV: boolean;
  BACKSTAGE_PAGE_MODE?: string;
  BACKSTAGE_FORM_SUBMISSIONS_ENABLED?: string;
}

export const formSubmissionsEnabled = (env: FormsEnvironment = {
  DEV: import.meta.env.DEV,
  BACKSTAGE_PAGE_MODE: import.meta.env.BACKSTAGE_PAGE_MODE,
  BACKSTAGE_FORM_SUBMISSIONS_ENABLED: import.meta.env.BACKSTAGE_FORM_SUBMISSIONS_ENABLED,
}): boolean =>
  !env.DEV
  && env.BACKSTAGE_PAGE_MODE?.trim() !== "legacy-preview"
  && env.BACKSTAGE_FORM_SUBMISSIONS_ENABLED === "true";
