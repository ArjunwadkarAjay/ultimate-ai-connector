export declare const DEFAULT_MODEL_CATALOG_DATA: {
    readonly version: "2026.11.0";
    readonly models: readonly [{
        readonly id: "smollm2-135m-instruct";
        readonly name: "SmolLM2 135M Instruct";
        readonly family: "smollm";
        readonly parametersBillion: 0.135;
        readonly quantizationBits: 8;
        readonly contextWindow: 2048;
        readonly license: "apache-2.0";
        readonly gguf: {
            readonly repo: "bartowski/SmolLM2-135M-Instruct-GGUF";
            readonly revision: "09816acd5d99df7be770d85ea30822623dab342c";
            readonly file: "SmolLM2-135M-Instruct-Q8_0.gguf";
            readonly sizeBytes: 144811360;
            readonly sha256: "5a1395716f7913741cc51d98581b9b1228d80987a9f7d3664106742eb06bba83";
        };
        readonly mlc: {
            readonly modelId: "SmolLM2-135M-Instruct-q0f16-MLC";
            readonly vramRequiredMB: 360;
            readonly f32ModelId: "SmolLM2-135M-Instruct-q0f32-MLC";
            readonly f32VramRequiredMB: 720;
        };
    }, {
        readonly id: "smollm2-360m-instruct";
        readonly name: "SmolLM2 360M Instruct";
        readonly family: "smollm";
        readonly parametersBillion: 0.36;
        readonly quantizationBits: 8;
        readonly contextWindow: 4096;
        readonly license: "apache-2.0";
        readonly gguf: {
            readonly repo: "HuggingFaceTB/SmolLM2-360M-Instruct-GGUF";
            readonly revision: "593b5a2e04c8f3e4ee880263f93e0bd2901ad47f";
            readonly file: "smollm2-360m-instruct-q8_0.gguf";
            readonly sizeBytes: 386404992;
            readonly sha256: "48ab3034d0dd401fbc721eb1df3217902fee7dab9078992d66431f09b7750201";
        };
        readonly mlc: {
            readonly modelId: "SmolLM2-360M-Instruct-q4f16_1-MLC";
            readonly vramRequiredMB: 376;
            readonly f32ModelId: "SmolLM2-360M-Instruct-q4f32_1-MLC";
            readonly f32VramRequiredMB: 580;
        };
    }, {
        readonly id: "qwen2.5-0.5b-instruct";
        readonly name: "Qwen2.5 0.5B Instruct";
        readonly family: "qwen";
        readonly parametersBillion: 0.5;
        readonly quantizationBits: 4;
        readonly contextWindow: 4096;
        readonly license: "apache-2.0";
        readonly gguf: {
            readonly repo: "Qwen/Qwen2.5-0.5B-Instruct-GGUF";
            readonly revision: "9217f5db79a29953eb74d5343926648285ec7e67";
            readonly file: "qwen2.5-0.5b-instruct-q4_k_m.gguf";
            readonly sizeBytes: 491400032;
            readonly sha256: "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db";
        };
        readonly mlc: {
            readonly modelId: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";
            readonly vramRequiredMB: 945;
            readonly f32ModelId: "Qwen2.5-0.5B-Instruct-q4f32_1-MLC";
            readonly f32VramRequiredMB: 1061;
        };
    }, {
        readonly id: "llama-3.2-1b-instruct";
        readonly name: "Llama 3.2 1B Instruct";
        readonly family: "llama";
        readonly parametersBillion: 1.24;
        readonly quantizationBits: 4;
        readonly contextWindow: 4096;
        readonly license: "llama3.2";
        readonly gguf: {
            readonly repo: "bartowski/Llama-3.2-1B-Instruct-GGUF";
            readonly revision: "067b946cf014b7c697f3654f621d577a3e3afd1c";
            readonly file: "Llama-3.2-1B-Instruct-Q4_K_M.gguf";
            readonly sizeBytes: 807694464;
            readonly sha256: "6f85a640a97cf2bf5b8e764087b1e83da0fdb51d7c9fab7d0fece9385611df83";
        };
        readonly mlc: {
            readonly modelId: "Llama-3.2-1B-Instruct-q4f16_1-MLC";
            readonly vramRequiredMB: 879;
            readonly f32ModelId: "Llama-3.2-1B-Instruct-q4f32_1-MLC";
            readonly f32VramRequiredMB: 1129;
        };
    }, {
        readonly id: "smollm2-1.7b-instruct";
        readonly name: "SmolLM2 1.7B Instruct";
        readonly family: "smollm";
        readonly parametersBillion: 1.7;
        readonly quantizationBits: 4;
        readonly contextWindow: 4096;
        readonly license: "apache-2.0";
        readonly gguf: {
            readonly repo: "HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF";
            readonly revision: "2d4a76a30b4af41ecd395c35725ac11688d4cfe4";
            readonly file: "smollm2-1.7b-instruct-q4_k_m.gguf";
            readonly sizeBytes: 1055609536;
            readonly sha256: "decd2598bc2c8ed08c19adc3c8fdd461ee19ed5708679d1c54ef54a5a30d4f33";
        };
        readonly mlc: {
            readonly modelId: "SmolLM2-1.7B-Instruct-q4f16_1-MLC";
            readonly vramRequiredMB: 1774;
            readonly f32ModelId: "SmolLM2-1.7B-Instruct-q4f32_1-MLC";
            readonly f32VramRequiredMB: 2693;
        };
    }, {
        readonly id: "qwen2.5-1.5b-instruct";
        readonly name: "Qwen2.5 1.5B Instruct";
        readonly family: "qwen";
        readonly parametersBillion: 1.54;
        readonly quantizationBits: 4;
        readonly contextWindow: 4096;
        readonly license: "apache-2.0";
        readonly gguf: {
            readonly repo: "Qwen/Qwen2.5-1.5B-Instruct-GGUF";
            readonly revision: "91cad51170dc346986eccefdc2dd33a9da36ead9";
            readonly file: "qwen2.5-1.5b-instruct-q4_k_m.gguf";
            readonly sizeBytes: 1117320736;
            readonly sha256: "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e";
        };
        readonly mlc: {
            readonly modelId: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC";
            readonly vramRequiredMB: 1630;
            readonly f32ModelId: "Qwen2.5-1.5B-Instruct-q4f32_1-MLC";
            readonly f32VramRequiredMB: 1889;
        };
    }, {
        readonly id: "llama-3.2-3b-instruct";
        readonly name: "Llama 3.2 3B Instruct";
        readonly family: "llama";
        readonly parametersBillion: 3.21;
        readonly quantizationBits: 4;
        readonly contextWindow: 4096;
        readonly license: "llama3.2";
        readonly gguf: {
            readonly repo: "bartowski/Llama-3.2-3B-Instruct-GGUF";
            readonly revision: "5ab33fa94d1d04e903623ae72c95d1696f09f9e8";
            readonly file: "Llama-3.2-3B-Instruct-Q4_K_M.gguf";
            readonly sizeBytes: 2019377696;
            readonly sha256: "6c1a2b41161032677be168d354123594c0e6e67d2b9227c84f296ad037c728ff";
        };
        readonly mlc: {
            readonly modelId: "Llama-3.2-3B-Instruct-q4f16_1-MLC";
            readonly vramRequiredMB: 2264;
            readonly f32ModelId: "Llama-3.2-3B-Instruct-q4f32_1-MLC";
            readonly f32VramRequiredMB: 2952;
        };
    }, {
        readonly id: "phi-3.5-mini-instruct";
        readonly name: "Phi-3.5 Mini Instruct";
        readonly family: "phi";
        readonly parametersBillion: 3.82;
        readonly quantizationBits: 4;
        readonly contextWindow: 4096;
        readonly license: "mit";
        readonly gguf: {
            readonly repo: "bartowski/Phi-3.5-mini-instruct-GGUF";
            readonly revision: "6d70da17e749a471ccb62ade694486011a75cda3";
            readonly file: "Phi-3.5-mini-instruct-Q4_K_M.gguf";
            readonly sizeBytes: 2393232672;
            readonly sha256: "e4165e3a71af97f1b4820da61079826d8752a2088e313af0c7d346796c38eff5";
        };
        readonly mlc: {
            readonly modelId: "Phi-3.5-mini-instruct-q4f16_1-MLC";
            readonly vramRequiredMB: 3672;
            readonly f32ModelId: "Phi-3.5-mini-instruct-q4f32_1-MLC";
            readonly f32VramRequiredMB: 5484;
        };
    }, {
        readonly id: "qwen2.5-7b-instruct";
        readonly name: "Qwen2.5 7B Instruct";
        readonly family: "qwen";
        readonly parametersBillion: 7.62;
        readonly quantizationBits: 4;
        readonly contextWindow: 8192;
        readonly license: "apache-2.0";
        readonly gguf: {
            readonly repo: "bartowski/Qwen2.5-7B-Instruct-GGUF";
            readonly revision: "8911e8a47f92bac19d6f5c64a2e2095bd2f7d031";
            readonly file: "Qwen2.5-7B-Instruct-Q4_K_M.gguf";
            readonly sizeBytes: 4683074240;
            readonly sha256: "65b8fcd92af6b4fefa935c625d1ac27ea29dcb6ee14589c55a8f115ceaaa1423";
        };
        readonly mlc: {
            readonly modelId: "Qwen2.5-7B-Instruct-q4f16_1-MLC";
            readonly vramRequiredMB: 5107;
            readonly f32ModelId: "Qwen2.5-7B-Instruct-q4f32_1-MLC";
            readonly f32VramRequiredMB: 5901;
        };
    }, {
        readonly id: "llama-3.1-8b-instruct";
        readonly name: "Llama 3.1 8B Instruct";
        readonly family: "llama";
        readonly parametersBillion: 8.03;
        readonly quantizationBits: 4;
        readonly contextWindow: 8192;
        readonly license: "llama3.1";
        readonly gguf: {
            readonly repo: "bartowski/Meta-Llama-3.1-8B-Instruct-GGUF";
            readonly revision: "bf5b95e96dac0462e2a09145ec66cae9a3f12067";
            readonly file: "Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf";
            readonly sizeBytes: 4920739232;
            readonly sha256: "7b064f5842bf9532c91456deda288a1b672397a54fa729aa665952863033557c";
        };
        readonly mlc: {
            readonly modelId: "Llama-3.1-8B-Instruct-q4f16_1-MLC";
            readonly vramRequiredMB: 5001;
            readonly f32ModelId: "Llama-3.1-8B-Instruct-q4f32_1-MLC";
            readonly f32VramRequiredMB: 6102;
        };
    }];
    readonly tiers: {
        readonly browser: {
            readonly "0": "smollm2-360m-instruct";
            readonly "1": "qwen2.5-0.5b-instruct";
            readonly "2": "qwen2.5-1.5b-instruct";
            readonly "3": "llama-3.2-3b-instruct";
            readonly "4": "phi-3.5-mini-instruct";
        };
        readonly node: {
            readonly "0": "smollm2-360m-instruct";
            readonly "1": "qwen2.5-1.5b-instruct";
            readonly "2": "llama-3.2-3b-instruct";
            readonly "3": "qwen2.5-7b-instruct";
            readonly "4": "llama-3.1-8b-instruct";
        };
    };
    readonly families: {
        readonly browser: {
            readonly smollm: {
                readonly "0": "smollm2-360m-instruct";
                readonly "2": "smollm2-1.7b-instruct";
            };
            readonly qwen: {
                readonly "0": "qwen2.5-0.5b-instruct";
                readonly "2": "qwen2.5-1.5b-instruct";
            };
            readonly llama: {
                readonly "1": "llama-3.2-1b-instruct";
                readonly "3": "llama-3.2-3b-instruct";
            };
            readonly phi: {
                readonly "4": "phi-3.5-mini-instruct";
            };
        };
        readonly node: {
            readonly smollm: {
                readonly "0": "smollm2-360m-instruct";
                readonly "1": "smollm2-1.7b-instruct";
            };
            readonly qwen: {
                readonly "0": "qwen2.5-0.5b-instruct";
                readonly "1": "qwen2.5-1.5b-instruct";
                readonly "3": "qwen2.5-7b-instruct";
            };
            readonly llama: {
                readonly "1": "llama-3.2-1b-instruct";
                readonly "2": "llama-3.2-3b-instruct";
                readonly "4": "llama-3.1-8b-instruct";
            };
            readonly phi: {
                readonly "3": "phi-3.5-mini-instruct";
            };
        };
    };
    readonly tasks: {
        readonly models: readonly [{
            readonly id: "whisper-tiny";
            readonly name: "Whisper Tiny";
            readonly tasks: readonly ["speech-to-text"];
            readonly repo: "Xenova/whisper-tiny";
            readonly revision: "5332fcc35e32a33b86612b9a57a89be7906102b1";
            readonly runtime: "pipeline";
            readonly parametersMillion: 39;
            readonly sizeMB: 45;
            readonly license: "mit";
            readonly languages: "multilingual";
            readonly pipelineTask: "automatic-speech-recognition";
            readonly gpuSizeMB: 75;
            readonly dtypes: {
                readonly webgpu: {
                    readonly encoder_model: "fp32";
                    readonly decoder_model_merged: "q4";
                };
            };
        }, {
            readonly id: "whisper-base";
            readonly name: "Whisper Base";
            readonly tasks: readonly ["speech-to-text"];
            readonly repo: "Xenova/whisper-base";
            readonly revision: "64da57285918e20ea79ea5c88eed7197933abaa8";
            readonly runtime: "pipeline";
            readonly parametersMillion: 74;
            readonly sizeMB: 80;
            readonly license: "mit";
            readonly languages: "multilingual";
            readonly pipelineTask: "automatic-speech-recognition";
            readonly gpuSizeMB: 130;
            readonly dtypes: {
                readonly webgpu: {
                    readonly encoder_model: "fp32";
                    readonly decoder_model_merged: "q4";
                };
            };
        }, {
            readonly id: "whisper-small";
            readonly name: "Whisper Small";
            readonly tasks: readonly ["speech-to-text"];
            readonly repo: "Xenova/whisper-small";
            readonly revision: "2d67713f236afa48a18992566e7647f6ca848e13";
            readonly runtime: "pipeline";
            readonly parametersMillion: 244;
            readonly sizeMB: 260;
            readonly license: "mit";
            readonly languages: "multilingual";
            readonly pipelineTask: "automatic-speech-recognition";
            readonly gpuSizeMB: 420;
            readonly preferGpu: true;
            readonly dtypes: {
                readonly webgpu: {
                    readonly encoder_model: "fp32";
                    readonly decoder_model_merged: "q4";
                };
            };
        }, {
            readonly id: "moonshine-base";
            readonly name: "Moonshine Base (English)";
            readonly tasks: readonly ["speech-to-text"];
            readonly repo: "onnx-community/moonshine-base-ONNX";
            readonly revision: "b1e9b6aae3c3c7298f10c3798393fdf38e8fbbad";
            readonly runtime: "pipeline";
            readonly parametersMillion: 61;
            readonly sizeMB: 65;
            readonly license: "mit";
            readonly languages: "en";
            readonly pipelineTask: "automatic-speech-recognition";
        }, {
            readonly id: "speecht5-tts";
            readonly name: "SpeechT5 TTS";
            readonly tasks: readonly ["text-to-speech"];
            readonly repo: "Xenova/speecht5_tts";
            readonly revision: "1723781b8ce2d02f0400c8337be04ae8ee3d6d56";
            readonly runtime: "pipeline";
            readonly parametersMillion: 144;
            readonly sizeMB: 160;
            readonly license: "mit";
            readonly languages: "en";
            readonly pipelineTask: "text-to-speech";
            readonly defaults: {
                readonly speakerEmbeddings: "https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/speaker_embeddings.bin";
                readonly vocoderRevision: "cf980c3610d7b7f20919960031066ef7905737bd";
            };
            readonly dtypes: {
                readonly webgpu: "fp32";
                readonly webgpuNoF16: "fp32";
                readonly wasm: "fp32";
                readonly cpu: "fp32";
            };
            readonly gpuSizeMB: 600;
        }, {
            readonly id: "supertonic-tts";
            readonly name: "Supertonic TTS";
            readonly tasks: readonly ["text-to-speech"];
            readonly repo: "onnx-community/Supertonic-TTS-ONNX";
            readonly revision: "cff123c84b0655d9d647641f1b532c3cbb8f7faa";
            readonly runtime: "pipeline";
            readonly parametersMillion: 66;
            readonly sizeMB: 260;
            readonly license: "see-model-card";
            readonly languages: "en";
            readonly pipelineTask: "text-to-speech";
            readonly defaults: {
                readonly speakerEmbeddings: "https://huggingface.co/onnx-community/Supertonic-TTS-ONNX/resolve/main/voices/F1.bin";
            };
        }, {
            readonly id: "all-minilm-l6-v2";
            readonly name: "all-MiniLM-L6-v2";
            readonly tasks: readonly ["embeddings"];
            readonly repo: "Xenova/all-MiniLM-L6-v2";
            readonly revision: "751bff37182d3f1213fa05d7196b954e230abad9";
            readonly runtime: "pipeline";
            readonly parametersMillion: 23;
            readonly sizeMB: 23;
            readonly license: "apache-2.0";
            readonly languages: "en";
            readonly pipelineTask: "feature-extraction";
            readonly defaults: {
                readonly pooling: "mean";
                readonly dimensions: 384;
            };
        }, {
            readonly id: "bge-small-en-v1.5";
            readonly name: "BGE Small EN v1.5";
            readonly tasks: readonly ["embeddings"];
            readonly repo: "Xenova/bge-small-en-v1.5";
            readonly revision: "ea104dacec62c0de699686887e3f920caeb4f3e3";
            readonly runtime: "pipeline";
            readonly parametersMillion: 33;
            readonly sizeMB: 34;
            readonly license: "mit";
            readonly languages: "en";
            readonly pipelineTask: "feature-extraction";
            readonly defaults: {
                readonly pooling: "cls";
                readonly dimensions: 384;
            };
        }, {
            readonly id: "multilingual-e5-small";
            readonly name: "Multilingual E5 Small";
            readonly tasks: readonly ["embeddings"];
            readonly repo: "Xenova/multilingual-e5-small";
            readonly revision: "761b726dd34fb83930e26aab4e9ac3899aa1fa78";
            readonly runtime: "pipeline";
            readonly parametersMillion: 118;
            readonly sizeMB: 120;
            readonly license: "mit";
            readonly languages: "multilingual";
            readonly pipelineTask: "feature-extraction";
            readonly defaults: {
                readonly pooling: "mean";
                readonly dimensions: 384;
                readonly queryPrefix: "query: ";
                readonly documentPrefix: "passage: ";
            };
        }, {
            readonly id: "vit-gpt2-captioning";
            readonly name: "ViT-GPT2 Image Captioning";
            readonly tasks: readonly ["image-to-text", "video-to-text"];
            readonly repo: "Xenova/vit-gpt2-image-captioning";
            readonly revision: "077550ae0729f9af280c9d885ea9b0380fc8e815";
            readonly runtime: "pipeline";
            readonly parametersMillion: 239;
            readonly sizeMB: 245;
            readonly license: "apache-2.0";
            readonly languages: "en";
            readonly pipelineTask: "image-to-text";
        }, {
            readonly id: "smolvlm-256m";
            readonly name: "SmolVLM 256M Instruct";
            readonly tasks: readonly ["image-text-to-text", "video-to-text"];
            readonly repo: "HuggingFaceTB/SmolVLM-256M-Instruct";
            readonly revision: "d039ab0d4b9311b617e8ffec1d06c8464364aeb3";
            readonly runtime: "vlm";
            readonly parametersMillion: 256;
            readonly sizeMB: 260;
            readonly license: "apache-2.0";
            readonly languages: "en";
            readonly preferGpu: true;
            readonly gpuSizeMB: 300;
            readonly dtypes: {
                readonly webgpu: {
                    readonly embed_tokens: "fp16";
                    readonly vision_encoder: "q4";
                    readonly decoder_model_merged: "q4";
                };
                readonly webgpuNoF16: {
                    readonly embed_tokens: "fp32";
                    readonly vision_encoder: "q4";
                    readonly decoder_model_merged: "q4";
                };
                readonly wasm: {
                    readonly embed_tokens: "fp32";
                    readonly vision_encoder: "q8";
                    readonly decoder_model_merged: "q8";
                };
                readonly cpu: {
                    readonly embed_tokens: "fp32";
                    readonly vision_encoder: "q8";
                    readonly decoder_model_merged: "q8";
                };
            };
        }, {
            readonly id: "smolvlm-500m";
            readonly name: "SmolVLM 500M Instruct";
            readonly tasks: readonly ["image-text-to-text", "video-to-text"];
            readonly repo: "HuggingFaceTB/SmolVLM-500M-Instruct";
            readonly revision: "753c1752602b5e739af7a7fa6947a635051897a3";
            readonly runtime: "vlm";
            readonly parametersMillion: 507;
            readonly sizeMB: 520;
            readonly license: "apache-2.0";
            readonly languages: "en";
            readonly preferGpu: true;
            readonly gpuSizeMB: 560;
            readonly dtypes: {
                readonly webgpu: {
                    readonly embed_tokens: "fp16";
                    readonly vision_encoder: "q4";
                    readonly decoder_model_merged: "q4";
                };
                readonly webgpuNoF16: {
                    readonly embed_tokens: "fp32";
                    readonly vision_encoder: "q4";
                    readonly decoder_model_merged: "q4";
                };
                readonly wasm: {
                    readonly embed_tokens: "fp32";
                    readonly vision_encoder: "q8";
                    readonly decoder_model_merged: "q8";
                };
                readonly cpu: {
                    readonly embed_tokens: "fp32";
                    readonly vision_encoder: "q8";
                    readonly decoder_model_merged: "q8";
                };
            };
        }, {
            readonly id: "vit-base-patch16-224";
            readonly name: "ViT Base (ImageNet)";
            readonly tasks: readonly ["image-classification"];
            readonly repo: "Xenova/vit-base-patch16-224";
            readonly revision: "66fef688e8dbe77dd9d5aa256353f9ad8b0ef799";
            readonly runtime: "pipeline";
            readonly parametersMillion: 86;
            readonly sizeMB: 90;
            readonly license: "apache-2.0";
            readonly pipelineTask: "image-classification";
        }, {
            readonly id: "yolos-tiny";
            readonly name: "YOLOS Tiny";
            readonly tasks: readonly ["object-detection"];
            readonly repo: "Xenova/yolos-tiny";
            readonly revision: "4c9a10a995f309a4183e74e0f5e9963418e7462d";
            readonly runtime: "pipeline";
            readonly parametersMillion: 6.5;
            readonly sizeMB: 8;
            readonly license: "apache-2.0";
            readonly pipelineTask: "object-detection";
        }, {
            readonly id: "detr-resnet-50";
            readonly name: "DETR ResNet-50";
            readonly tasks: readonly ["object-detection"];
            readonly repo: "Xenova/detr-resnet-50";
            readonly revision: "8be7ab59ff663484ee9ba2e8d8f267330d5ad03e";
            readonly runtime: "pipeline";
            readonly parametersMillion: 41;
            readonly sizeMB: 45;
            readonly license: "apache-2.0";
            readonly pipelineTask: "object-detection";
        }, {
            readonly id: "janus-pro-1b";
            readonly name: "Janus-Pro 1B";
            readonly tasks: readonly ["text-to-image"];
            readonly repo: "onnx-community/Janus-Pro-1B-ONNX";
            readonly revision: "04efdf2e36cb07a034b0d94f7322356b292f0418";
            readonly runtime: "janus";
            readonly parametersMillion: 1500;
            readonly sizeMB: 1500;
            readonly license: "deepseek";
            readonly languages: "en";
            readonly requiresWebGPU: true;
            readonly preferGpu: true;
            readonly gpuSizeMB: 1500;
            readonly dtypes: {
                readonly webgpu: {
                    readonly prepare_inputs_embeds: "q4";
                    readonly language_model: "q4f16";
                    readonly lm_head: "fp16";
                    readonly gen_head: "fp16";
                    readonly gen_img_embeds: "fp16";
                    readonly image_decode: "fp32";
                };
                readonly webgpuNoF16: {
                    readonly prepare_inputs_embeds: "fp32";
                    readonly language_model: "q4";
                    readonly lm_head: "fp32";
                    readonly gen_head: "fp32";
                    readonly gen_img_embeds: "fp32";
                    readonly image_decode: "fp32";
                };
            };
        }, {
            readonly id: "swin2sr-lightweight-x2";
            readonly name: "Swin2SR Lightweight ×2";
            readonly tasks: readonly ["image-upscale"];
            readonly repo: "Xenova/swin2SR-lightweight-x2-64";
            readonly revision: "92a21aca5713f20faf9a87590cdfbdce2e34112c";
            readonly runtime: "pipeline";
            readonly pipelineTask: "image-to-image";
            readonly parametersMillion: 1;
            readonly sizeMB: 6;
            readonly license: "apache-2.0";
            readonly defaults: {
                readonly scale: 2;
            };
        }, {
            readonly id: "swin2sr-classical-x2";
            readonly name: "Swin2SR Classical ×2";
            readonly tasks: readonly ["image-upscale"];
            readonly repo: "Xenova/swin2SR-classical-sr-x2-64";
            readonly revision: "71e28a83cfb61f5dc95bafdeebf2815167914f2b";
            readonly runtime: "pipeline";
            readonly pipelineTask: "image-to-image";
            readonly parametersMillion: 12;
            readonly sizeMB: 18;
            readonly license: "apache-2.0";
            readonly defaults: {
                readonly scale: 2;
            };
            readonly gpuSizeMB: 50;
            readonly preferGpu: true;
            readonly dtypes: {
                readonly webgpu: "fp32";
                readonly webgpuNoF16: "fp32";
            };
        }, {
            readonly id: "swin2sr-realworld-x4";
            readonly name: "Swin2SR Real-world ×4 (photos)";
            readonly tasks: readonly ["image-upscale"];
            readonly repo: "Xenova/swin2SR-realworld-sr-x4-64-bsrgan-psnr";
            readonly revision: "d0e9926970c93e472ce2392373d72597fc849027";
            readonly runtime: "pipeline";
            readonly pipelineTask: "image-to-image";
            readonly parametersMillion: 12;
            readonly sizeMB: 20;
            readonly license: "apache-2.0";
            readonly defaults: {
                readonly scale: 4;
            };
            readonly gpuSizeMB: 50;
            readonly preferGpu: true;
            readonly dtypes: {
                readonly webgpu: "fp32";
                readonly webgpuNoF16: "fp32";
            };
        }];
        readonly tiers: {
            readonly browser: {
                readonly "speech-to-text": {
                    readonly "0": "whisper-tiny";
                    readonly "1": "whisper-base";
                    readonly "2": "whisper-base";
                    readonly "3": "whisper-small";
                    readonly "4": "whisper-small";
                };
                readonly "text-to-speech": {
                    readonly "0": "speecht5-tts";
                    readonly "1": "speecht5-tts";
                    readonly "2": "speecht5-tts";
                    readonly "3": "speecht5-tts";
                    readonly "4": "speecht5-tts";
                };
                readonly embeddings: {
                    readonly "0": "all-minilm-l6-v2";
                    readonly "1": "all-minilm-l6-v2";
                    readonly "2": "bge-small-en-v1.5";
                    readonly "3": "bge-small-en-v1.5";
                    readonly "4": "bge-small-en-v1.5";
                };
                readonly "image-to-text": {
                    readonly "0": "vit-gpt2-captioning";
                    readonly "1": "vit-gpt2-captioning";
                    readonly "2": "vit-gpt2-captioning";
                    readonly "3": "vit-gpt2-captioning";
                    readonly "4": "vit-gpt2-captioning";
                };
                readonly "image-text-to-text": {
                    readonly "0": "smolvlm-256m";
                    readonly "1": "smolvlm-256m";
                    readonly "2": "smolvlm-256m";
                    readonly "3": "smolvlm-500m";
                    readonly "4": "smolvlm-500m";
                };
                readonly "image-classification": {
                    readonly "0": "vit-base-patch16-224";
                    readonly "1": "vit-base-patch16-224";
                    readonly "2": "vit-base-patch16-224";
                    readonly "3": "vit-base-patch16-224";
                    readonly "4": "vit-base-patch16-224";
                };
                readonly "object-detection": {
                    readonly "0": "detr-resnet-50";
                    readonly "1": "detr-resnet-50";
                    readonly "2": "detr-resnet-50";
                    readonly "3": "detr-resnet-50";
                    readonly "4": "detr-resnet-50";
                };
                readonly "text-to-image": {
                    readonly "3": "janus-pro-1b";
                    readonly "4": "janus-pro-1b";
                };
                readonly "video-to-text": {
                    readonly "0": "vit-gpt2-captioning";
                    readonly "1": "vit-gpt2-captioning";
                    readonly "2": "vit-gpt2-captioning";
                    readonly "3": "smolvlm-500m";
                    readonly "4": "smolvlm-500m";
                };
                readonly "image-upscale": {
                    readonly "0": "swin2sr-lightweight-x2";
                    readonly "1": "swin2sr-lightweight-x2";
                    readonly "2": "swin2sr-lightweight-x2";
                    readonly "3": "swin2sr-realworld-x4";
                    readonly "4": "swin2sr-realworld-x4";
                };
            };
            readonly node: {
                readonly "speech-to-text": {
                    readonly "0": "whisper-tiny";
                    readonly "1": "whisper-base";
                    readonly "2": "whisper-small";
                    readonly "3": "whisper-small";
                    readonly "4": "whisper-small";
                };
                readonly "text-to-speech": {
                    readonly "0": "speecht5-tts";
                    readonly "1": "speecht5-tts";
                    readonly "2": "speecht5-tts";
                    readonly "3": "speecht5-tts";
                    readonly "4": "speecht5-tts";
                };
                readonly embeddings: {
                    readonly "0": "all-minilm-l6-v2";
                    readonly "1": "all-minilm-l6-v2";
                    readonly "2": "bge-small-en-v1.5";
                    readonly "3": "bge-small-en-v1.5";
                    readonly "4": "bge-small-en-v1.5";
                };
                readonly "image-to-text": {
                    readonly "0": "vit-gpt2-captioning";
                    readonly "1": "vit-gpt2-captioning";
                    readonly "2": "vit-gpt2-captioning";
                    readonly "3": "vit-gpt2-captioning";
                    readonly "4": "vit-gpt2-captioning";
                };
                readonly "image-text-to-text": {
                    readonly "0": "smolvlm-256m";
                    readonly "1": "smolvlm-256m";
                    readonly "2": "smolvlm-256m";
                    readonly "3": "smolvlm-500m";
                    readonly "4": "smolvlm-500m";
                };
                readonly "image-classification": {
                    readonly "0": "vit-base-patch16-224";
                    readonly "1": "vit-base-patch16-224";
                    readonly "2": "vit-base-patch16-224";
                    readonly "3": "vit-base-patch16-224";
                    readonly "4": "vit-base-patch16-224";
                };
                readonly "object-detection": {
                    readonly "0": "detr-resnet-50";
                    readonly "1": "detr-resnet-50";
                    readonly "2": "detr-resnet-50";
                    readonly "3": "detr-resnet-50";
                    readonly "4": "detr-resnet-50";
                };
                readonly "text-to-image": {};
                readonly "video-to-text": {
                    readonly "0": "vit-gpt2-captioning";
                    readonly "1": "vit-gpt2-captioning";
                    readonly "2": "smolvlm-256m";
                    readonly "3": "smolvlm-500m";
                    readonly "4": "smolvlm-500m";
                };
                readonly "image-upscale": {
                    readonly "0": "swin2sr-lightweight-x2";
                    readonly "1": "swin2sr-lightweight-x2";
                    readonly "2": "swin2sr-classical-x2";
                    readonly "3": "swin2sr-realworld-x4";
                    readonly "4": "swin2sr-realworld-x4";
                };
            };
        };
        readonly families: {
            readonly browser: {
                readonly "speech-to-text": {
                    readonly whisper: {
                        readonly "0": "whisper-tiny";
                        readonly "1": "whisper-base";
                        readonly "3": "whisper-small";
                    };
                    readonly moonshine: {
                        readonly "0": "moonshine-base";
                    };
                };
                readonly embeddings: {
                    readonly minilm: {
                        readonly "0": "all-minilm-l6-v2";
                    };
                    readonly bge: {
                        readonly "0": "bge-small-en-v1.5";
                    };
                    readonly e5: {
                        readonly "0": "multilingual-e5-small";
                    };
                };
                readonly "object-detection": {
                    readonly yolos: {
                        readonly "0": "yolos-tiny";
                    };
                    readonly detr: {
                        readonly "0": "detr-resnet-50";
                    };
                };
            };
            readonly node: {
                readonly "speech-to-text": {
                    readonly whisper: {
                        readonly "0": "whisper-tiny";
                        readonly "1": "whisper-base";
                        readonly "2": "whisper-small";
                    };
                    readonly moonshine: {
                        readonly "0": "moonshine-base";
                    };
                };
                readonly embeddings: {
                    readonly minilm: {
                        readonly "0": "all-minilm-l6-v2";
                    };
                    readonly bge: {
                        readonly "0": "bge-small-en-v1.5";
                    };
                    readonly e5: {
                        readonly "0": "multilingual-e5-small";
                    };
                };
                readonly "object-detection": {
                    readonly yolos: {
                        readonly "0": "yolos-tiny";
                    };
                    readonly detr: {
                        readonly "0": "detr-resnet-50";
                    };
                };
            };
        };
    };
};
