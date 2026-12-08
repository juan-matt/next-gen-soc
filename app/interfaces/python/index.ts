export interface TacticsPython {
  id: string;
  name: string;
  description: string;
  version: string;
  url: string;
  created: Date;
  modified: Date;
  technique_codes: string[];
  techniques: TechniquesPython[];
}

export interface TechniquesPython {
  id: string;
  name: string;
  description: string;
  version: string;
  url: string;
  created: Date;
  modified: Date;
  subTechniques?: TechniquesPython[];
}

export interface DataSourcePython {
  code: string;
  name: string;
  url: string;
}
