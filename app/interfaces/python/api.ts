import { DataSourcePython, TacticsPython } from '@/interfaces/python';

export interface IMITREATTACKPythonAPI {
  filename: string;
  timestamp: Date;
  tactics: TacticsPython[];
}

export interface IMITREATTACKDataSourcesPythonAPI {
  dataSources: DataSourcePython[];
  techniqueToDataSources: Record<string, string[]>;
}
