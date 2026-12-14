import { createDictionary, DrugDictionaryData } from '../core';
import data from '../data/drug-dictionary.uk.json';

/** Generic reference list of headache-related drugs (bundled; no network request). */
export const DRUG_DICTIONARY = createDictionary(data as DrugDictionaryData);
