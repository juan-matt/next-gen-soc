'use client';

import CustomAutoComplete from '@/components/custom/CustomAutoComplete';
import CustomAutoCompleteSolo from '@/components/custom/CustomAutoCompleteSolo';
import CustomButton from '@/components/custom/CustomButton';
import CustomSeverity from '@/components/custom/CustomSeverity';
import CustomTextField from '@/components/custom/CustomTextField';
import useLoading from '@/hooks/useLoading';
import useTechnique from '@/hooks/useTechnique';
import useUseCase from '@/hooks/useUseCase';
import useUseCaseCategory from '@/hooks/useUseCaseCategory';
import {
  ITactic,
  ITechnique,
  IUseCase,
  IUseCaseCategory
} from '@/interfaces/core';
import { PlaylistAdd as ParseIcon } from '@mui/icons-material';
import {
  Alert,
  AutocompleteRenderInputParams,
  Box,
  TextField,
  Tooltip
} from '@mui/material';
import {
  ChangeEvent,
  ReactElement,
  SyntheticEvent,
  useCallback,
  useEffect,
  useState
} from 'react';

interface UseCaseDetectionFormProps {
  id?: string;
  initialName?: string;
  initialDescription?: string;
  initialClassification?: string;
  initialSeverity?: string;
  initialRiskScore?: number;
  initialCategoryIdentifiers?: string[];
  initialTechniqueCodes?: string[];
  submitLabel: string;
  handleSuccess?: (id?: string) => void;
}

export default function UseCaseDetectionForm({
  id,
  initialName = '',
  initialDescription = '',
  initialClassification = '',
  initialSeverity = '',
  initialRiskScore = 0,
  initialCategoryIdentifiers = [],
  initialTechniqueCodes = [],
  submitLabel,
  handleSuccess
}: UseCaseDetectionFormProps): ReactElement {
  const {
    useCaseCategories = [],
    isLoading: isLoadingUseCaseCategories,
    isValidating: isValidatingUseCaseCategories
  } = useUseCaseCategory({ isFetch: true });
  const {
    techniques = [],
    isLoading: isLoadingTechniques,
    isValidating: isValidatingTechniques
  } = useTechnique();
  const {
    useCases = [],
    classifications,
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate
  } = useUseCase({
    id: id ?? '',
    fetchAll: !!id
  });

  const [uniqueTactics, setUniqueTactics] = useState<ITactic[]>([]);
  const [form, setForm] = useState<IUseCase>((): IUseCase => ({
    id: '',
    name: initialName,
    description: initialDescription,
    severity: initialSeverity,
    riskScore: initialRiskScore ?? 0,
    classification: initialClassification,
    useCaseCategories: [],
    techniques: []
  }));
  const handleUniqueTactics = useCallback(
    (tempTechniques: ITechnique[]): void => {
      const tempUniqueTactics: ITactic[] = [];
      tempTechniques.forEach((technique: ITechnique): void => {
        tempUniqueTactics.push(...(technique.tactics ?? []));
      });
      setUniqueTactics(
        tempUniqueTactics
          .filter(
            (tactic: ITactic, index: number, self: ITactic[]): boolean =>
              index ===
              self.findIndex(
                (otherTactic: ITactic): boolean =>
                  otherTactic.code === tactic.code
              )
          )
          .sort(
            (tacticA: ITactic, tacticB: ITactic): number =>
              (tacticA.sortOrder ?? 0) - (tacticB.sortOrder ?? 0)
          )
      );
    },
    []
  );

  useEffect((): void => {
    if (id && useCases && useCases.length === 1) {
      const useCase = useCases[0];
      const currentUseCaseCategories = useCase
        .useCaseCategories!.map(
          (useCaseCategory: IUseCaseCategory): IUseCaseCategory | undefined =>
            useCaseCategories!.find(
              (matchedUseCaseCategory: IUseCaseCategory): boolean =>
                matchedUseCaseCategory.identifier === useCaseCategory.identifier
            )
        )
        .filter(
          (
            useCaseCategory: IUseCaseCategory | undefined
          ): useCaseCategory is IUseCaseCategory => !!useCaseCategory
        );
      const currentTechniques = useCase
        .techniques!.map((technique: ITechnique): ITechnique | undefined =>
          techniques.find(
            (matchedTechnique: ITechnique): boolean =>
              matchedTechnique.code === technique.code
          )
        )
        .filter(
          (technique: ITechnique | undefined): technique is ITechnique =>
            !!technique
        );
      setForm({
        id: useCase.id,
        name: useCase.name,
        description: useCase.description,
        classification: useCase.classification,
        severity: useCase.severity,
        riskScore: useCase.riskScore,
        useCaseCategories: currentUseCaseCategories,
        techniques: currentTechniques
      });
      handleUniqueTactics(currentTechniques);
    }
  }, [id, useCases, useCaseCategories, techniques, handleUniqueTactics]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    if (event.target.name === 'riskScore' && event.target.value !== '') {
      let riskScore = parseInt(event.target.value);
      if (isNaN(riskScore) || riskScore < 1) riskScore = 1;
      else if (riskScore > 100) riskScore = 100;

      let severity = 'low';
      if (riskScore >= 76) severity = 'critical';
      else if (riskScore >= 51) severity = 'high';
      else if (riskScore >= 26) severity = 'medium';

      setForm({ ...form, riskScore: riskScore, severity: severity });
    } else {
      setForm({ ...form, [event.target.name]: event.target.value });
    }
  };
  const handleChangeUseCaseCategory = (
    _: SyntheticEvent<Element, Event>,
    selectedUseCaseCategories: IUseCaseCategory[]
  ): void => {
    setForm({ ...form, useCaseCategories: selectedUseCaseCategories });
  };
  const handleChangeTechniques = (
    _: SyntheticEvent<Element, Event>,
    selectedTechniques: ITechnique[]
  ): void => {
    const tempTechniques = [...selectedTechniques];
    selectedTechniques.forEach((technique: ITechnique): void => {
      if (technique.code!.includes('.')) {
        const parent = techniques.find(
          (candidateTechnique: ITechnique): boolean =>
            candidateTechnique.code === technique.code!.split('.')[0]
        );
        const exists = tempTechniques.some(
          (existingTechnique: ITechnique): boolean =>
            existingTechnique.code === technique.code!.split('.')[0]
        );
        if (parent && !exists) tempTechniques.push(parent);
      }
    });
    handleUniqueTactics(tempTechniques);
    setForm({ ...form, techniques: tempTechniques });
  };
  const handleChangeAutocompleteSolo =
    (field: string) =>
    (_: SyntheticEvent, value: string | null): void => {
      setForm((prevState: IUseCase) => ({
        ...prevState,
        [field]: value ?? ''
      }));
    };

  const [rawTechniques, setRawTechniques] = useState<string>(
    initialTechniqueCodes?.join(', ') ?? ''
  );
  const [rawCategories, setRawCategories] = useState<string>(
    initialCategoryIdentifiers?.join(', ') ?? ''
  );
  const { onSuccess, onError } = useLoading();
  const handleParseRawTechniques = (): void => {
    const uniqueCodes = [
      ...new Set(
        rawTechniques
          .split(/[, ]+/)
          .map((code: string): string => code.trim().toUpperCase())
          .filter((code: string): boolean => code.length > 0)
      )
    ];

    const matched: ITechnique[] = [];
    const notMatched: string[] = [];
    uniqueCodes.forEach((code: string): void => {
      const techniqueMatch = techniques.find(
        (technique: ITechnique): boolean =>
          (technique.code ?? '').toUpperCase() === code
      );
      if (techniqueMatch) matched.push(techniqueMatch);
      else notMatched.push(code);
    });

    const merged = [...(form.techniques ?? [])];
    matched.forEach((technique: ITechnique): void => {
      if (
        !merged.some(
          (mergedTechnique: ITechnique): boolean =>
            mergedTechnique.code === technique.code
        )
      ) {
        merged.push(technique);
      }
    });

    const finalMerged = [...merged];
    merged.forEach((technique: ITechnique): void => {
      if (technique.code!.includes('.')) {
        const parentCode = technique.code!.split('.')[0];
        const parentTechnique = techniques.find(
          (candidateTechnique: ITechnique): boolean =>
            candidateTechnique.code === parentCode
        );
        const isExists = finalMerged.some(
          (existingTechnique: ITechnique): boolean =>
            existingTechnique.code === parentCode
        );
        if (parentTechnique && !isExists) finalMerged.push(parentTechnique);
      }
    });

    handleUniqueTactics(finalMerged);
    setForm({ ...form, techniques: finalMerged });
    setRawTechniques('');

    if (matched.length > 0 && notMatched.length === 0) {
      onSuccess(`${matched.length} technique(s) parsed successfully.`);
    } else {
      onError(
        `${matched.length} technique(s) parsed successfully. The following code(s) are invalid: ${notMatched.join(', ')}`,
        false
      );
    }
  };
  const handleParseRawCategories = (): void => {
    const uniqueIdentifiers = [
      ...new Set(
        rawCategories
          .split(/[, ]+/)
          .map((identifier: string): string => identifier.trim().toUpperCase())
          .filter((identifier: string): boolean => identifier.length > 0)
      )
    ];

    const matched: IUseCaseCategory[] = [];
    const notMatched: string[] = [];
    uniqueIdentifiers.forEach((identifier: string): void => {
      const useCaseCategoryMatch = useCaseCategories!.find(
        (useCaseCategory: IUseCaseCategory): boolean =>
          (useCaseCategory.identifier ?? '').toUpperCase() === identifier
      );
      if (useCaseCategoryMatch) matched.push(useCaseCategoryMatch);
      else notMatched.push(identifier);
    });

    const merged = [...(form.useCaseCategories ?? [])];
    matched.forEach((useCaseCategory: IUseCaseCategory): void => {
      if (
        !merged.some(
          (mergedUseCaseCategory: IUseCaseCategory): boolean =>
            mergedUseCaseCategory.identifier === useCaseCategory.identifier
        )
      )
        merged.push(useCaseCategory);
    });

    setForm({ ...form, useCaseCategories: merged });
    setRawCategories('');

    if (matched.length > 0 && notMatched.length === 0) {
      onSuccess(`${matched.length} category(-ies) parsed successfully.`);
    } else {
      onError(
        `${matched.length} category(-ies) parsed successfully. The following identifier(s) are invalid: ${notMatched.join(', ')}`,
        false
      );
    }
  };

  const handleAction = async (): Promise<void> => {
    const payload: IUseCase = {
      name: form.name,
      description: form.description,
      severity: form.severity,
      riskScore: form.riskScore,
      classification: form.classification,
      useCaseCategoryIds: (form.useCaseCategories ?? []).map(
        (useCaseCategory: IUseCaseCategory): string => useCaseCategory.id!
      ),
      techniqueIds: (form.techniques ?? []).map(
        (technique: ITechnique): string => technique.id!
      )
    };
    if (id) {
      const isSuccess = await handleUpdate(id, payload);
      if (isSuccess && handleSuccess) {
        handleSuccess(id);
      }
    } else {
      const addedUseCase = await handleAdd(payload);
      if (addedUseCase && handleSuccess) {
        handleSuccess(addedUseCase.id ?? undefined);
      }
    }
  };

  return (
    <Box className="mt-4 flex flex-col space-y-4">
      <Box>
        <Alert className="mb-4" severity="info">
          <Box className="text-xs font-semibold">Use Case Severity</Box>
          <Box className="mb-1 text-xs">
            Once a risk score is filled in, the severity will be set
            automatically for you.
          </Box>
          <Box className="w-50 text-xs">
            <Box className="flex border-b font-semibold">
              <Box className="w-20">Severity</Box>
              <Box>Risk Score Range</Box>
            </Box>
            {[
              { label: 'Low', min: '01', max: '25' },
              { label: 'Medium', min: '26', max: '50' },
              { label: 'High', min: '51', max: '75' },
              { label: 'Critical', min: '76', max: '100' }
            ].map((row) => (
              <Box key={row.label} className="flex items-center">
                <Box className="w-20">{row.label}</Box>
                <Box className="w-5">{row.min}</Box>
                <Box className="w-3">-</Box>
                <Box className="w-5">{row.max}</Box>
              </Box>
            ))}
          </Box>
          {form.severity && form.riskScore! >= 1 && form.riskScore! <= 100 && (
            <Box className="mt-2 w-fit bg-white dark:bg-transparent">
              <CustomSeverity
                severity={form.severity!}
                riskScore={form.riskScore!}
              />
            </Box>
          )}
        </Alert>
        <Box className="flex flex-row space-x-3">
          <Box className="w-3/4">
            <CustomTextField
              label="Use Case Name"
              name="name"
              value={form.name!}
              handleChange={handleChange}
            />
          </Box>
          <Box className="w-1/4">
            <CustomTextField
              label="Use Case Risk Score"
              name="riskScore"
              type="number"
              value={form.riskScore!.toString()}
              handleChange={handleChange}
            />
          </Box>
        </Box>
      </Box>
      <Box>
        <CustomTextField
          multiline
          label="Use Case Description"
          name="description"
          value={form.description!}
          handleChange={handleChange}
        />
      </Box>
      <Box>
        <CustomAutoCompleteSolo
          options={classifications}
          value={form.classification ?? ''}
          isLoading={isLoading || isValidating}
          handleAction={handleChangeAutocompleteSolo('classification')}
          renderInput={(
            params: AutocompleteRenderInputParams
          ): ReactElement => (
            <TextField
              {...params}
              fullWidth
              name="classification"
              label="Use Case Classification"
            />
          )}
        />
      </Box>
      <Box>
        <Box className="mb-6 flex flex-row space-x-3">
          <Box className="flex-1">
            <CustomTextField
              label="Cyber Kill Chain Bulk Categories"
              name="rawCategories"
              value={rawCategories}
              handleChange={(e): void => setRawCategories(e.target.value)}
            />
          </Box>
          <Box className="flex h-14 items-stretch">
            <Tooltip title="Parse Raw Categories">
              <span className="flex h-full">
                <CustomButton
                  label=""
                  fullWidth={false}
                  color="secondary"
                  isLoading={
                    isLoadingUseCaseCategories || isValidatingUseCaseCategories
                  }
                  isDisable={rawCategories.length === 0}
                  startIcon={<ParseIcon />}
                  handleAction={handleParseRawCategories}
                />
              </span>
            </Tooltip>
          </Box>
        </Box>
        <CustomAutoComplete
          options={useCaseCategories!}
          value={form.useCaseCategories ?? []}
          isLoading={
            isLoadingUseCaseCategories || isValidatingUseCaseCategories
          }
          getOptionLabel={(useCaseCategory: IUseCaseCategory): string =>
            `${useCaseCategory.identifier} - ${useCaseCategory.name}`
          }
          renderInput={(params): ReactElement => (
            <TextField
              {...params}
              fullWidth
              label="Cyber Kill Chain Categories"
            />
          )}
          renderOptionValue={(option: IUseCaseCategory): string =>
            `${option.identifier} - ${option.name}`
          }
          handleAction={handleChangeUseCaseCategory}
        />
      </Box>
      <Box>
        <Alert className="mb-4" severity="info">
          <Box className="text-xs font-semibold">MITRE ATT&CK Tactics</Box>
          <Box className="mb-1 text-xs">
            Once a technique is chosen, the related tactic will be auto-filled
            for you.
          </Box>
          <Box component="ul" className="m-0 list-disc pl-4">
            {uniqueTactics.map((tactic: ITactic) => (
              <Box component="li" key={tactic.id} className="text-xs">
                {tactic.code} - {tactic.name}
              </Box>
            ))}
          </Box>
        </Alert>
        <Box className="mb-6 flex flex-row space-x-3">
          <Box className="flex-1">
            <CustomTextField
              label="MITRE ATT&CK Bulk Techniques"
              name="rawTechniques"
              value={rawTechniques}
              handleChange={(e): void => setRawTechniques(e.target.value)}
            />
          </Box>
          <Box className="flex h-14 items-stretch">
            <Tooltip title="Parse Raw Techniques">
              <span className="flex h-full">
                <CustomButton
                  label=""
                  fullWidth={false}
                  color="secondary"
                  isLoading={isLoadingTechniques || isValidatingTechniques}
                  isDisable={rawTechniques.length === 0}
                  startIcon={<ParseIcon />}
                  handleAction={handleParseRawTechniques}
                />
              </span>
            </Tooltip>
          </Box>
        </Box>
        <CustomAutoComplete
          options={techniques}
          value={form.techniques ?? []}
          isLoading={isLoadingTechniques || isValidatingTechniques}
          getOptionLabel={(technique: ITechnique): string =>
            `${technique.code} - ${technique.name}`
          }
          renderInput={(
            params: AutocompleteRenderInputParams
          ): ReactElement => (
            <TextField {...params} fullWidth label="MITRE ATT&CK Techniques" />
          )}
          renderOptionValue={(option: ITechnique): string =>
            `${option.code} - ${option.name}`
          }
          handleAction={handleChangeTechniques}
        />
      </Box>
      <CustomButton
        label={submitLabel}
        isLoading={isAction}
        isDisable={isLoading || isValidating || !form.name}
        handleAction={handleAction}
      />
    </Box>
  );
}
