// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";

contract CredentialRegistry is AccessControl, Pausable {

    struct Credential {
        bytes32 dataHash;
        string ipfsCID;
        address issuer;
        uint256 issuedAt;
        uint256 expiresAt;
        Status status;
    }

    enum Status {
        Active,
        Revoked,
        Reinstated
    }

    mapping(uint256 => Credential) public credentials;

    bytes32 public constant ISSUER_ROLE =
        keccak256("ISSUER_ROLE");

    event CredentialIssued(
        uint256 indexed id,
        address indexed issuer,
        bytes32 dataHash
    );

    function issueCredential(
        uint256 id,
        bytes32 dataHash,
        string memory ipfsCID,
        uint256 expiresAt
    ) external onlyRole(ISSUER_ROLE) whenNotPaused {

        require(id != 0, "Invalid credential ID");
        require(dataHash != bytes32(0), "Invalid hash");
        require(bytes(ipfsCID).length > 0, "Empty IPFS CID");
        require(expiresAt > block.timestamp, "Invalid expiry date");
        require(credentials[id].issuer == address(0), "Credential already exists");

        credentials[id] = Credential({
            dataHash: dataHash,
            ipfsCID: ipfsCID,
            issuer: msg.sender,
            issuedAt: block.timestamp,
            expiresAt: expiresAt,
            status: Status.Active
        });

        emit CredentialIssued(id, msg.sender, dataHash);
    }
}