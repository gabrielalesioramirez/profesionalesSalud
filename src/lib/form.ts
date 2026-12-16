/** Campo de texto de un formulario; "" si falta o si es un archivo. */
export function textField(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}
