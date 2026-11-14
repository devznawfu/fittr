from typing import Optional
from pydantic import BaseModel, EmailStr, Field

class RegisterSchema(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    name: Optional[str] = Field(None, max_length=100)

class LoginSchema(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1)

class RefreshTokenSchema(BaseModel):
    refresh_token: Optional[str] = None

class ForgotPasswordSchema(BaseModel):
    email: EmailStr

class ResetPasswordSchema(BaseModel):
    token: str = Field(..., min_length=10)
    new_password: str = Field(..., min_length=8, max_length=128)

