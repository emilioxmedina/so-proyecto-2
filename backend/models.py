from pydantic import BaseModel, Field


class StartConfig(BaseModel):
    num_mesas: int = Field(5, ge=2, le=10)
    num_clientes: int = Field(7, ge=3, le=15)
    num_cocineros: int = Field(3, ge=1, le=5)
    num_meseros: int = Field(2, ge=1, le=4)
    escenario: int = Field(0, ge=0, le=5)
