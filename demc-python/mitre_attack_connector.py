from os import remove
from tempfile import NamedTemporaryFile

from mitreattack.stix20 import MitreAttackData
from requests import get, RequestException

from utils import get_timestamp

TACTIC_URL = "https://raw.githubusercontent.com/mitre-attack/attack-stix-data/refs/heads/master/enterprise-attack/enterprise-attack.json"
DATA_SOURCE_URL = "https://raw.githubusercontent.com/mitre-attack/attack-stix-data/refs/heads/master/enterprise-attack/enterprise-attack-17.1.json"


class MitreAttack:
    def __init__(self, file_path):
        self.data = MitreAttackData(file_path)

    def get_tactics_with_techniques(self):
        tactics = self.data.get_tactics(remove_revoked_deprecated=True)
        tactics_with_techniques = []
        for tactic in tactics:
            technique_codes = []
            techniques = self.data.get_techniques_by_tactic(
                tactic_shortname=tactic.get("x_mitre_shortname"),
                domain="enterprise-attack",
                remove_revoked_deprecated=True
            )
            filtered_techniques = [{
                "id": technique.get("external_references")[0]["external_id"],
                "name": technique.get("name"),
                "description": technique.get("description"),
                "version": technique.get("x_mitre_version"),
                "url": technique.get("external_references")[0]["url"],
                "created": technique.get("created"),
                "modified": technique.get("modified")
            } for technique in techniques if not technique.get("x_mitre_is_subtechnique", False)]
            for filtered_technique in filtered_techniques:
                technique_codes.append(filtered_technique["id"])
                filtered_technique["subTechniques"] = [{
                    "id": technique.get("external_references")[0]["external_id"],
                    "name": filtered_technique["name"] + ': ' + technique.get("name"),
                    "description": technique.get("description"),
                    "version": technique.get("x_mitre_version"),
                    "url": technique.get("external_references")[0]["url"],
                    "created": technique.get("created"),
                    "modified": technique.get("modified")
                } for technique in techniques if filtered_technique["id"] in technique.get("external_references")[0]["external_id"] and technique.get("x_mitre_is_subtechnique", True)]
            tactics_with_techniques.append({
                "id": tactic.get("external_references")[0]["external_id"],
                "name": tactic.get("name"),
                "description": tactic.get("description"),
                "version": tactic.get("x_mitre_version"),
                "url": tactic.get("external_references")[0]["url"],
                "created": tactic.get("created"),
                "modified": tactic.get("modified"),
                "technique_codes": technique_codes,
                "techniques": filtered_techniques
            })
        return {"tactics": tactics_with_techniques}

    def get_data_sources_with_techniques(self):
        raw_data_sources = self.data.get_datasources(remove_revoked_deprecated=True)
        data_sources = []
        data_source_by_stix_id = {}
        for data_source in raw_data_sources:
            external_references = data_source.get("external_references", [])
            external_id = next((reference["external_id"] for reference in external_references if reference.get("source_name") == "mitre-attack"), None)
            external_url = next((reference["url"] for reference in external_references if reference.get("source_name") == "mitre-attack"), None)
            if external_id:
                data_source_info = {"code": external_id, "name": data_source.get("name", ""), "url": external_url or ""}
                data_sources.append(data_source_info)
                data_source_by_stix_id[data_source["id"]] = data_source_info

        data_components = self.data.get_datacomponents(remove_revoked_deprecated=True)
        data_component_to_source_code = {
            data_component["id"]: data_source_by_stix_id[data_component["x_mitre_data_source_ref"]]["code"]
            for data_component in data_components
            if data_component.get("x_mitre_data_source_ref") in data_source_by_stix_id
        }

        technique_data_sources = {}
        for data_component_id, entries in self.data.get_all_techniques_detected_by_all_datacomponents().items():
            source_code = data_component_to_source_code.get(data_component_id)
            if not source_code:
                continue
            for entry in entries:
                technique = entry["object"]
                external_references = technique.get("external_references", [])
                technique_code = next((reference["external_id"] for reference in external_references if reference.get("source_name") == "mitre-attack"), None)
                if technique_code:
                    technique_data_sources.setdefault(technique_code, set()).add(source_code)

        return {
            "dataSources": data_sources,
            "techniqueToDataSources": {
                technique_code: sorted(source_codes)
                for technique_code, source_codes in technique_data_sources.items()
            }
        }


def _fetch_with_temp_file(url, method, error_label, timeout: int = 30):
    try:
        response = get(url, timeout=timeout)
        response.raise_for_status()
        with NamedTemporaryFile(suffix='.json', delete=False, mode='wb') as temp_file:
            temp_file.write(response.content)
            temp_file_path = temp_file.name
        try:
            return method(MitreAttack(temp_file_path))
        finally:
            remove(temp_file_path)
    except RequestException as error:
        print(f"[{get_timestamp()}] ERROR: Failed to fetch {error_label}: {error}")
        return None


def fetch_tactics():
    return _fetch_with_temp_file(
        TACTIC_URL,
        MitreAttack.get_tactics_with_techniques,
        "MITRE ATT&CK tactics"
    )


def fetch_data_sources():
    return _fetch_with_temp_file(
        DATA_SOURCE_URL,
        MitreAttack.get_data_sources_with_techniques,
        "MITRE ATT&CK data sources"
    )
