
# Academic Credentials Registry

## Project Information

- University: Taibah University
- College: College of Computer Science and Engineering
- Department: Cybersecurity
- Course: CYB433 – Blockchain Technologies
- Instructor: Dr. Faisal Albalwy
- Group: G8
- Section: F1

## Project Overview

Academic Credentials Registry is a blockchain-based system designed to issue, verify, and manage academic credentials using Ethereum smart contracts. The system aims to prevent fraudulent academic credentials and protect graduates' personal information by storing credential hashes and IPFS CIDs instead of personal data in plain text.

## Team Members

| No. | Student Name | Student ID |
| --- | --- | --- |
| 1 | Sarah Saad Alamri | 4453225 |
| 2 | Ruba Abdulrahman Alhejaili | 4452575 |
| 3 | Afnan Mohammed Noor | 4452887 |
| 4 | Atheer Essa Aloufi | 4453471 |
| 5 | Hawra Adel Alnakhli | 4453837 |
| 6 | Fatimah Osama Alharbi | 4453935 |
| 7 | Yara Obaidallah Alharbi | 4450562 |
| 8 | Mawadah Fahad Al-Juhani | 4456223 |

## Technologies and Tools

- Solidity
- Ethereum
- Hardhat
- OpenZeppelin
- Node.js
- Mocha and Chai
- Slither
- IPFS
- Sepolia Testnet
- Etherscan

## Installation

```bash
npm install
```

## Compile Smart Contract

```bash
npx hardhat compile
```

## Run Tests

```bash
npm test
```

## Test Coverage

```bash
npm run coverage
```

## Deployment Information

- Network: Ethereum Sepolia Testnet
- Chain ID: 11155111
- Contract Address: 0x78ba062334A24969De72E70CB4817591205ea55B
- Etherscan Link: https://sepolia.etherscan.io/address/0x78ba062334A24969De72E70CB4817591205ea55B#code

## Security
Private keys and API keys must be stored in the local `.env` file and must never be committed or uploaded to GitHub. The `.env.example` file contains only empty environment variables.
