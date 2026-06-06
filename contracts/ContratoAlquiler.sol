// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title ContratoAlquiler
 * @dev Registra y verifica hashes SHA-256 de contratos de alquiler de vehículos.
 * Solo el owner (microservicio backend) puede registrar contratos.
 */
contract ContratoAlquiler {

    address public owner;

    struct RegistroContrato {
        string  hashDocumento;
        uint256 timestamp;
        address registradoPor;
        bool    existe;
    }

    mapping(string => RegistroContrato) private registros;
    string[] public listaContratos;

    event ContratoRegistrado(
        string indexed contratoId,
        string hashDocumento,
        uint256 timestamp,
        address registradoPor
    );

    event ContratoVerificado(
        string indexed contratoId,
        bool esValido,
        uint256 timestamp
    );

    modifier soloOwner() {
        require(msg.sender == owner, "No autorizado: solo el owner puede registrar");
        _;
    }

    modifier contratoNoExiste(string memory contratoId) {
        require(!registros[contratoId].existe, "El contrato ya fue registrado");
        _;
    }

    modifier contratoExiste(string memory contratoId) {
        require(registros[contratoId].existe, "El contrato no existe en blockchain");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function registrarContrato(
        string memory contratoId,
        string memory hashDocumento
    )
        external
        soloOwner
        contratoNoExiste(contratoId)
    {
        require(bytes(contratoId).length > 0, "contratoId no puede estar vacio");
        require(bytes(hashDocumento).length == 64, "Hash SHA-256 debe tener 64 caracteres hex");

        registros[contratoId] = RegistroContrato({
            hashDocumento:  hashDocumento,
            timestamp:      block.timestamp,
            registradoPor:  msg.sender,
            existe:         true
        });

        listaContratos.push(contratoId);

        emit ContratoRegistrado(
            contratoId,
            hashDocumento,
            block.timestamp,
            msg.sender
        );
    }

    function verificarContrato(
        string memory contratoId,
        string memory hashDocumento
    )
        external
        contratoExiste(contratoId)
        returns (bool esValido)
    {
        esValido = keccak256(bytes(registros[contratoId].hashDocumento))
                   == keccak256(bytes(hashDocumento));

        emit ContratoVerificado(contratoId, esValido, block.timestamp);
        return esValido;
    }

    function obtenerRegistro(string memory contratoId)
        external
        view
        contratoExiste(contratoId)
        returns (
            string memory hashDocumento,
            uint256 timestamp,
            address registradoPor
        )
    {
        RegistroContrato memory reg = registros[contratoId];
        return (reg.hashDocumento, reg.timestamp, reg.registradoPor);
    }

    function existeContrato(string memory contratoId)
        external
        view
        returns (bool)
    {
        return registros[contratoId].existe;
    }

    function totalContratos() external view returns (uint256) {
        return listaContratos.length;
    }
}
