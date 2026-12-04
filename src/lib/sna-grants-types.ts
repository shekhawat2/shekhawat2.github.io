export type SnaGrantField = {
  label: string;
  value: string;
};

export type SnaGrantRecord = {
  id: string;
  schoolName: string;
  agencyCode: string;
  grantName: string;
  component: string;
  subcomponent: string;
  sourceSheet: string;
  amount: string;
  fields: SnaGrantField[];
  sanctionUrl?: string;
  guidelinesUrl?: string;
};
