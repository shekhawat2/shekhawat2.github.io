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

export type SnaGrantComponentSummary = {
  name: string;
  allocation: number;
  block: number;
  expenditure: number;
};

export type SnaGrantSummary = {
  allocation: number;
  block: number;
  expenditure: number;
  remaining: number;
  components: SnaGrantComponentSummary[];
};

export type SnaGrantSchoolSummary = {
  schoolName: string;
  agencyCode: string;
  expenditure: number;
  components: Array<{
    name: string;
    expenditure: number;
  }>;
};
