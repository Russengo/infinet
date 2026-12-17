import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";
import Usuario from "./Usuario.js";
import Inventario from "./inventario.js";

const StockTecnico = sequelize.define(
  "StockTecnico",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    id_tecnico: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "usuarios",
        key: "id_usuario",
      },
    },
    id_producto: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "inventario",
        key: "id_producto",
      },
    },
    cantidad: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
  },
  {
    tableName: "stock_tecnico",
    timestamps: false,
  }
);

StockTecnico.belongsTo(Usuario, {
  foreignKey: "id_tecnico",
  targetKey: "id_usuario",
  as: "tecnico",
});
StockTecnico.belongsTo(Inventario, {
  foreignKey: "id_producto",
  targetKey: "id_producto",
  as: "producto",
});

export default StockTecnico;
