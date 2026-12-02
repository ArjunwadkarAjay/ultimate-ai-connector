
import { GenerateOptions } from './src/engine';

const options: GenerateOptions = {
    temperature: 0.7,
    topP: 0.9,
    topK: 40,
    presencePenalty: 0.5,
    frequencyPenalty: 0.5,
    repeatPenalty: 1.1,
    minP: 0.05,
    stop: ['\n', 'User:'],
    seed: 42,
    responseFormat: { type: 'json_object' },
    logitBias: { '50256': -100 }
};

console.log('GenerateOptions type validation successful:', options);
